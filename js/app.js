document.addEventListener('DOMContentLoaded', () => {
    // ----------------------------------------------------
    // Tab Navigation Logic
    // ----------------------------------------------------
    const navItems = document.querySelectorAll('.nav-item');
    const tabContents = document.querySelectorAll('.tab-content');

    function switchTab(tabId) {
        navItems.forEach(i => {
            const navBtn = i.querySelector('button');
            i.classList.toggle('active', navBtn.getAttribute('data-tab') === tabId);
        });
        tabContents.forEach(t => {
            t.classList.toggle('active', t.id === tabId);
        });

        // OpenLayers bugfix: If the map container was hidden, size calculations
        // fail. We must trigger map.updateSize() when the map tab becomes visible.
        if (tabId === 'webgis-tab' && map) {
            setTimeout(() => {
                map.updateSize();
                // Fit bounds to ensure map is centered nicely
                fitToProvinces();
            }, 100);
        }
    }

    navItems.forEach(item => {
        const btn = item.querySelector('button');
        btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    // ----------------------------------------------------
    // OpenLayers WebGIS Dashboard Logic
    // ----------------------------------------------------

    // Initial map configuration for Nepal
    const initialCenter = ol.proj.fromLonLat([84.4, 28.25]);
    const nepalExtent = ol.proj.transformExtent(
        [78.5, 24.0, 90.0, 32.5],
        'EPSG:4326',
        'EPSG:3857'
    );
    const fitPadding = [20, 20, 20, 20];

    // Theme selector reference
    const themeSelect = document.getElementById('theme-select');

    // ----------------------------------------------------
    // Choropleth Styling and Classification Rules
    // ----------------------------------------------------

    // Get colors matching classifications
    function getColor(value, theme) {
        if (theme === 'density') {
            // Density breaks: 61, 115, 138, 192, 230, 301, 635
            return value > 500 ? '#800026' : // Madhesh (635)
                   value > 300 ? '#e31a1c' : // Bagmati (301)
                   value > 200 ? '#fc4e2a' : // Lumbini (230)
                   value > 150 ? '#fd8d3c' : // Koshi (192)
                   value > 100 ? '#feb24c' : // Sudurpashchim (138), Gandaki (115)
                                 '#fed976';  // Karnali (61)
        } else if (theme === 'forest') {
            // Forest breaks: 26.0, 39.5, 40.5, 41.5, 45.0, 53.0, 57.0
            return value > 55 ? '#005a32' : // Sudurpashchim (57%)
                   value > 50 ? '#238443' : // Bagmati (53%)
                   value > 43 ? '#41ab5d' : // Koshi (45%)
                   value > 40 ? '#78c679' : // Karnali (41.5%), Lumbini (40.5%)
                   value > 30 ? '#addd8e' : // Gandaki (39.5%)
                                '#d9f0a3';  // Madhesh (26.0%)
        } else {
            // Tourism Index breaks: 60, 65, 70, 75, 90, 95, 98
            return value > 97 ? '#4a1486' : // Gandaki (98)
                   value > 93 ? '#6a51a3' : // Bagmati (95)
                   value > 85 ? '#807dba' : // Lumbini (90)
                   value > 73 ? '#9e9ac8' : // Koshi (75)
                   value > 62 ? '#bcbddc' : // Karnali (70), Sudurpashchim (65)
                                '#dadaeb';  // Madhesh (60)
        }
    }

    function hexToRgba(hex, alpha) {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    let hoveredFeature = null;
    let selectedFeature = null;
    let pointerOverControl = false;
    const styleCache = {};

    function getFeatureKind(feature) {
        return feature ? feature.get('featureKind') : undefined;
    }

    function isFeatureSelected(feature) {
        if (!selectedFeature || !feature) {
            return false;
        }
        if (feature === selectedFeature) {
            return true;
        }
        return getFeatureKind(feature) === 'district' &&
            getFeatureKind(selectedFeature) === 'district';
    }

    function getInteractionState(feature) {
        if (isFeatureSelected(feature)) {
            return 'selected';
        }
        return feature === hoveredFeature ? 'hover' : 'default';
    }

    const outlineStyles = {
        default: { color: '#ffffff', width: 1.5, lineDash: [3, 3] },
        highlight: { color: '#0f172a', width: 3 }
    };

    function getInteractionZIndex(state) {
        return state === 'selected' ? 2 : state === 'hover' ? 1 : 0;
    }

    function createOutlineStroke(state) {
        const outline = state === 'default' ? outlineStyles.default : outlineStyles.highlight;
        return new ol.style.Stroke({
            color: outline.color,
            width: outline.width,
            lineDash: outline.lineDash
        });
    }

    function getProvinceStyle(color, state) {
        const cacheKey = `province|${color}|${state}`;
        if (!styleCache[cacheKey]) {
            const isHover = state === 'hover';
            const isSelected = state === 'selected';
            styleCache[cacheKey] = new ol.style.Style({
                fill: new ol.style.Fill({
                    color: hexToRgba(color, isSelected ? 0.95 : isHover ? 0.9 : 0.8)
                }),
                stroke: createOutlineStroke(state),
                zIndex: getInteractionZIndex(state)
            });
        }
        return styleCache[cacheKey];
    }

    // Dynamic style function for GeoJSON polygons
    function styleFeature(feature) {
        const theme = themeSelect.value;
        let value;
        if (theme === 'density') {
            value = feature.get('density');
        } else if (theme === 'forest') {
            value = feature.get('forest_cover');
        } else {
            value = feature.get('tourism_index');
        }

        const color = getColor(value, theme);
        return getProvinceStyle(color, getInteractionState(feature));
    }

    const boundaryStyleDefinitions = {
        district: {
            default: { fill: 'rgba(0, 0, 0, 0)' },
            hover: { fill: 'rgba(15, 23, 42, 0.12)' },
            selected: { fill: 'rgba(6, 182, 212, 0.45)' }
        },
        municipality: {
            default: { fill: 'rgba(249, 115, 22, 0.2)' },
            hover: { fill: 'rgba(249, 115, 22, 0.38)' },
            selected: { fill: 'rgba(219, 39, 119, 0.45)' }
        }
    };

    function getBoundaryStyle(kind, state) {
        const cacheKey = `boundary|${kind}|${state}`;
        if (!styleCache[cacheKey]) {
            const definition = boundaryStyleDefinitions[kind][state];
            styleCache[cacheKey] = new ol.style.Style({
                fill: new ol.style.Fill({ color: definition.fill }),
                stroke: createOutlineStroke(state),
                zIndex: getInteractionZIndex(state)
            });
        }
        return styleCache[cacheKey];
    }

    function createBoundaryStyleFunction(kind) {
        return feature => getBoundaryStyle(kind, getInteractionState(feature));
    }

    const styleDistrictFeature = createBoundaryStyleFunction('district');
    const styleMunicipalityFeature = createBoundaryStyleFunction('municipality');

    // ----------------------------------------------------
    // Basemaps
    // ----------------------------------------------------
    const esriAttribution = 'Tiles &copy; Esri &mdash; Source: Esri, HERE, Garmin, &copy; OpenStreetMap contributors, and the GIS User Community';
    const esriSatelliteAttribution = 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community';

    function createBasemapLayer(url, attribution) {
        return new ol.layer.Tile({
            source: new ol.source.XYZ({
                url: url,
                attributions: attribution,
                maxZoom: 20
            }),
            visible: false
        });
    }

    const basemaps = {
        light: createBasemapLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
            esriAttribution
        ),
        dark: createBasemapLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
            esriAttribution
        ),
        satellite: createBasemapLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            esriSatelliteAttribution
        )
    };

    // Add Default Basemap (Light)
    basemaps.light.setVisible(true);

    // Vector layer for provincial boundaries
    const vectorSource = new ol.source.Vector();
    const vectorLayer = new ol.layer.Vector({
        source: vectorSource,
        style: styleFeature
    });

    const boundaryGeoJsonFormat = new ol.format.GeoJSON({
        dataProjection: 'EPSG:4326',
        featureProjection: 'EPSG:3857'
    });

    const districtBoundarySource = new ol.source.Vector({
        url: 'data/shankhuwasabha_district.geojson',
        format: boundaryGeoJsonFormat
    });

    const municipalityBoundarySource = new ol.source.Vector({
        url: 'data/khandbari_municipality.geojson',
        format: boundaryGeoJsonFormat
    });

    const districtBoundaryLayer = new ol.layer.Vector({
        source: districtBoundarySource,
        style: styleDistrictFeature,
        zIndex: 10
    });

    const municipalityBoundaryLayer = new ol.layer.Vector({
        source: municipalityBoundarySource,
        style: styleMunicipalityFeature,
        zIndex: 20
    });

    // Initialize Map centered on Nepal
    const map = new ol.Map({
        target: 'map',
        layers: [
            basemaps.light,
            basemaps.dark,
            basemaps.satellite,
            vectorLayer,
            districtBoundaryLayer,
            municipalityBoundaryLayer
        ],
        view: new ol.View({
            projection: 'EPSG:3857',
            center: initialCenter,
            zoom: 7,
            minZoom: 6,
            maxZoom: 12,
            extent: nepalExtent, // Boundary limit for Nepal
            constrainOnlyCenter: true,
            enableRotation: false
        }),
        controls: ol.control.defaults.defaults({
            rotate: false
        })
    });

    const doubleClickZoomInteraction = map.getInteractions().getArray().find(
        interaction => interaction instanceof ol.interaction.DoubleClickZoom
    );
    let doubleClickZoomTimer = null;

    function suppressDoubleClickZoom() {
        if (!doubleClickZoomInteraction) {
            return;
        }
        doubleClickZoomInteraction.setActive(false);
        if (doubleClickZoomTimer) {
            clearTimeout(doubleClickZoomTimer);
        }
        doubleClickZoomTimer = setTimeout(() => {
            doubleClickZoomInteraction.setActive(true);
            doubleClickZoomTimer = null;
        }, 600);
    }

    // Custom Basemap Toggler Buttons
    const basemapButtons = document.querySelectorAll('.basemap-btn');
    basemapButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            // Remove active class
            basemapButtons.forEach(b => b.classList.remove('active'));
            // Add active class to clicked button
            e.currentTarget.classList.add('active');

            const selectedStyle = e.currentTarget.getAttribute('data-style');

            // Hide all basemaps and show selected one
            Object.keys(basemaps).forEach(key => {
                basemaps[key].setVisible(key === selectedStyle);
            });
        });
    });

    // ----------------------------------------------------
    // Smooth Map Animation and Feature Selection
    // ----------------------------------------------------

    const ANIMATION_DURATION = 1000;
    const HIT_TOLERANCE = 4;
    const hitDetectionLayers = [
        municipalityBoundaryLayer,
        districtBoundaryLayer,
        vectorLayer
    ];

    function easeInOutCubic(t) {
        return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    function getOverlayPanelElements() {
        return [
            infoPanelElement,
            legendPanelElement,
            boundaryControlElement,
            document.querySelector('.ol-zoom'),
            document.querySelector('.basemap-toggle-container')
        ].filter(Boolean);
    }

    function getResponsivePadding(extent) {
        const size = map.getSize();
        const mapElement = map.getTargetElement();
        if (!size || !size[0] || !size[1] || !mapElement) {
            return fitPadding.slice();
        }

        const mapRect = mapElement.getBoundingClientRect();
        if (!mapRect.width || !mapRect.height) {
            return fitPadding.slice();
        }

        const width = size[0];
        const height = size[1];
        const isMobile = width <= 640;
        const margin = isMobile ? 8 : 16;
        const gap = isMobile ? 6 : 10;

        const obstacles = getOverlayPanelElements().map(element => {
            const rect = element.getBoundingClientRect();
            if (!rect.width || !rect.height) {
                return null;
            }
            return {
                left: rect.left - mapRect.left - gap,
                top: rect.top - mapRect.top - gap,
                right: rect.right - mapRect.left + gap,
                bottom: rect.bottom - mapRect.top + gap
            };
        }).filter(Boolean);

        const minX = margin;
        const maxX = Math.max(width - margin, minX + 1);
        const minY = margin;
        const maxY = Math.max(height - margin, minY + 1);
        const xs = [minX, maxX];
        const ys = [minY, maxY];

        const addEdge = (values, value, low, high) => {
            if (value > low && value < high) {
                values.push(value);
            }
        };
        obstacles.forEach(rect => {
            addEdge(xs, rect.left, minX, maxX);
            addEdge(xs, rect.right, minX, maxX);
            addEdge(ys, rect.top, minY, maxY);
            addEdge(ys, rect.bottom, minY, maxY);
        });

        const sortedX = Array.from(new Set(xs)).sort((a, b) => a - b);
        const sortedY = Array.from(new Set(ys)).sort((a, b) => a - b);
        const view = map.getView();
        const maxZoomResolution = view.getResolutionForZoom(view.getMaxZoom());
        const minZoomResolution = view.getResolutionForZoom(view.getMinZoom());
        const hasExtent = Boolean(extent && extent.every(Number.isFinite));
        const intersects = (a, b) => (
            a.left < b.right && a.right > b.left &&
            a.top < b.bottom && a.bottom > b.top
        );

        let best = null;
        for (let xi = 0; xi < sortedX.length - 1; xi++) {
            for (let xj = xi + 1; xj < sortedX.length; xj++) {
                const x0 = sortedX[xi];
                const x1 = sortedX[xj];
                if (x1 - x0 < 24) {
                    continue;
                }
                for (let yi = 0; yi < sortedY.length - 1; yi++) {
                    for (let yj = yi + 1; yj < sortedY.length; yj++) {
                        const y0 = sortedY[yi];
                        const y1 = sortedY[yj];
                        if (y1 - y0 < 24) {
                            continue;
                        }
                        const freeRect = { left: x0, top: y0, right: x1, bottom: y1 };
                        if (obstacles.some(obstacle => intersects(freeRect, obstacle))) {
                            continue;
                        }

                        let rawResolution = 0;
                        let targetResolution = 0;
                        if (hasExtent) {
                            rawResolution = view.getResolutionForExtent(
                                extent,
                                [x1 - x0, y1 - y0]
                            );
                            targetResolution = Math.min(
                                Math.max(rawResolution, maxZoomResolution),
                                minZoomResolution
                            );
                        }
                        const candidate = {
                            padding: [y0, width - x1, height - y1, x0],
                            fits: !hasExtent || rawResolution <= minZoomResolution + 1e-9,
                            rawResolution: rawResolution,
                            targetResolution: targetResolution,
                            area: (x1 - x0) * (y1 - y0)
                        };

                        if (!best) {
                            best = candidate;
                            continue;
                        }
                        if (!hasExtent) {
                            if (candidate.area > best.area) {
                                best = candidate;
                            }
                            continue;
                        }
                        if (candidate.fits !== best.fits) {
                            if (candidate.fits) {
                                best = candidate;
                            }
                            continue;
                        }
                        if (candidate.fits) {
                            if (candidate.targetResolution < best.targetResolution - 1e-9 ||
                                (Math.abs(candidate.targetResolution - best.targetResolution) < 1e-9 &&
                                    candidate.area > best.area)) {
                                best = candidate;
                            }
                        } else if (candidate.rawResolution < best.rawResolution - 1e-9 ||
                            (Math.abs(candidate.rawResolution - best.rawResolution) < 1e-9 &&
                                candidate.area > best.area)) {
                            best = candidate;
                        }
                    }
                }
            }
        }

        return best ? best.padding : fitPadding.slice();
    }

    function animateToExtent(extent, options = {}) {
        if (!extent || !extent.every(Number.isFinite)) {
            return;
        }

        const view = map.getView();
        const size = map.getSize();
        if (!size || !size[0] || !size[1]) {
            return;
        }

        const padding = getResponsivePadding(extent);
        const availableWidth = Math.max(size[0] - padding[1] - padding[3], 1);
        const availableHeight = Math.max(size[1] - padding[0] - padding[2], 1);
        let resolution = view.getResolutionForExtent(extent, [availableWidth, availableHeight]);

        const minimumZoom = view.getMinZoom();
        const requestedMaxZoom = options.maxZoom !== undefined
            ? options.maxZoom
            : view.getMaxZoom();
        const maximumZoom = Math.min(requestedMaxZoom, view.getMaxZoom());
        resolution = Math.max(resolution, view.getResolutionForZoom(maximumZoom));
        resolution = Math.min(resolution, view.getResolutionForZoom(minimumZoom));

        const targetZoom = view.getZoomForResolution(resolution);
        const center = ol.extent.getCenter(extent);
        center[0] += ((padding[1] - padding[3]) / 2) * resolution;
        center[1] += ((padding[0] - padding[2]) / 2) * resolution;

        view.cancelAnimations();
        view.animate({
            center: view.getConstrainedCenter(center, resolution),
            zoom: targetZoom,
            duration: options.duration !== undefined ? options.duration : ANIMATION_DURATION,
            easing: easeInOutCubic
        });
    }

    function getFeatureProperties(feature) {
        if (!feature) {
            return undefined;
        }

        const kind = getFeatureKind(feature);
        if (kind === 'district') {
            const features = districtBoundarySource.getFeatures();
            const totalArea = features.reduce(
                (sum, item) => sum + (Number(item.get('area_sqkm')) || 0),
                0
            );
            return {
                kind: 'district',
                name: 'Sankhuwasabha District',
                featureType: 'District',
                district: 'Sankhuwasabha',
                province: feature.get('adm1_name') || 'Koshi',
                area: totalArea || Number(feature.get('area_sqkm')) || 0
            };
        }

        if (kind === 'municipality') {
            return {
                kind: 'municipality',
                name: 'Khandbari Municipality',
                featureType: 'Municipality',
                district: 'Sankhuwasabha',
                province: feature.get('adm1_name') || 'Koshi',
                area: Number(feature.get('area_sqkm')) || 0
            };
        }

        return {
            kind: 'province',
            name: feature.get('name'),
            adm_code: feature.get('adm_code'),
            population: feature.get('population'),
            area: feature.get('area'),
            density: feature.get('density'),
            forest_cover: feature.get('forest_cover'),
            tourism_index: feature.get('tourism_index')
        };
    }

    function getFeatureAtPixel(pixel) {
        for (let i = 0; i < hitDetectionLayers.length; i++) {
            const layer = hitDetectionLayers[i];
            if (!layer.getVisible()) {
                continue;
            }
            const source = layer.getSource();
            if (!source || source.getFeatures().length === 0) {
                continue;
            }
            const feature = map.forEachFeatureAtPixel(pixel, hitFeature => hitFeature, {
                layerFilter: candidate => candidate === layer,
                hitTolerance: HIT_TOLERANCE
            });
            if (feature) {
                return feature;
            }
        }
        return null;
    }

    function getFeatureFocusExtent(feature) {
        if (!feature) {
            return null;
        }
        if (getFeatureKind(feature) === 'district') {
            const districtExtent = districtBoundarySource.getExtent();
            if (districtExtent.every(Number.isFinite)) {
                return districtExtent;
            }
        }
        const geometry = feature.getGeometry();
        return geometry ? geometry.getExtent() : null;
    }

    function refreshFeatureVisual(feature) {
        if (!feature) {
            return;
        }
        if (getFeatureKind(feature) === 'district') {
            districtBoundarySource.getFeatures().forEach(item => item.changed());
        } else {
            feature.changed();
        }
    }

    function setSelectedFeature(feature) {
        const previousFeature = selectedFeature;
        selectedFeature = feature;

        if (previousFeature) {
            refreshFeatureVisual(previousFeature);
        }
        if (feature) {
            refreshFeatureVisual(feature);
        }
    }

    function setHoveredFeature(feature) {
        if (feature === hoveredFeature) {
            return;
        }

        const previousFeature = hoveredFeature;
        hoveredFeature = feature;

        if (previousFeature) {
            previousFeature.changed();
        }
        if (feature) {
            feature.changed();
        }

        map.getTargetElement().style.cursor = feature ? 'pointer' : '';
        infoPanel.update(getFeatureProperties(feature || selectedFeature));
    }

    function isPointerOverControl(evt) {
        const target = evt.originalEvent && evt.originalEvent.target;
        if (target instanceof Element) {
            return Boolean(target.closest('.ol-control, .basemap-toggle-container'));
        }
        return pointerOverControl;
    }

    map.on('pointermove', (evt) => {
        if (evt.dragging) {
            setHoveredFeature(null);
            return;
        }
        if (isPointerOverControl(evt)) {
            setHoveredFeature(null);
            return;
        }
        setHoveredFeature(getFeatureAtPixel(evt.pixel));
    });

    map.getViewport().addEventListener('mouseleave', () => {
        pointerOverControl = false;
        setHoveredFeature(null);
    });

    map.on('click', (evt) => {
        if (isPointerOverControl(evt)) {
            return;
        }
        const feature = getFeatureAtPixel(evt.pixel);
        if (!feature) {
            setSelectedFeature(null);
            infoPanel.update(undefined);
            return;
        }
        suppressDoubleClickZoom();
        setSelectedFeature(feature);
        infoPanel.update(getFeatureProperties(feature));
        animateToExtent(getFeatureFocusExtent(feature));
    });

    // ----------------------------------------------------
    // Custom Control Panels (Floating Panels)
    // ----------------------------------------------------

    // 1. Info Panel Control (Top-Right)
    const infoPanelElement = document.createElement('div');
    infoPanelElement.className = 'ol-control map-info-panel';

    const infoPanel = new ol.control.Control({ element: infoPanelElement });
    infoPanel.update = function (props) {
        if (!props) {
            infoPanelElement.innerHTML = '<h4>Province Statistics</h4>' +
                '<div class="info-tip">Hover over a province to view spatial statistics</div>';
            return;
        }

        if (props.kind && props.kind !== 'province') {
            const areaText = props.area.toLocaleString(undefined, {
                maximumFractionDigits: 2
            });
            infoPanelElement.innerHTML = `<h4>Boundary Statistics</h4>
                <table>
                    <tr>
                        <td>Name:</td>
                        <td>${props.name}</td>
                    </tr>
                    <tr>
                        <td>Type:</td>
                        <td>${props.featureType}</td>
                    </tr>
                    <tr>
                        <td>District:</td>
                        <td>${props.district}</td>
                    </tr>
                    <tr>
                        <td>Province:</td>
                        <td>${props.province}</td>
                    </tr>
                    <tr>
                        <td>Area:</td>
                        <td>${areaText} km²</td>
                    </tr>
                </table>`;
            return;
        }

        infoPanelElement.innerHTML = '<h4>Province Statistics</h4>' +
            `<table>
                <tr>
                    <td>Province Name:</td>
                    <td>${props.name}</td>
                </tr>
                <tr>
                    <td>Code:</td>
                    <td>${props.adm_code}</td>
                </tr>
                <tr>
                    <td>Population (2021):</td>
                    <td>${props.population.toLocaleString()}</td>
                </tr>
                <tr>
                    <td>Area:</td>
                    <td>${props.area.toLocaleString()} km²</td>
                </tr>
                <tr>
                    <td>Pop. Density:</td>
                    <td>${props.density} / km²</td>
                </tr>
                <tr>
                    <td>Forest Cover:</td>
                    <td>${props.forest_cover}%</td>
                </tr>
                <tr>
                    <td>Tourism Index:</td>
                    <td>${props.tourism_index} / 100</td>
                </tr>
            </table>`;
    };
    infoPanel.update();
    map.addControl(infoPanel);

    // 2. Legend Control (Bottom-Right)
    const legendPanelElement = document.createElement('div');
    legendPanelElement.className = 'ol-control map-legend-panel';

    const legendPanel = new ol.control.Control({ element: legendPanelElement });
    legendPanel.update = function () {
        const theme = themeSelect.value;
        let title = '';
        let grades = [];

        if (theme === 'density') {
            title = 'Pop. Density (/km²)';
            grades = [0, 100, 150, 200, 300, 500];
        } else if (theme === 'forest') {
            title = 'Forest Cover (%)';
            grades = [0, 30, 40, 43, 50, 55];
        } else {
            title = 'Tourism Index (1-100)';
            grades = [0, 62, 73, 85, 93, 97];
        }

        let html = `<h4>${title}</h4>`;

        for (let i = 0; i < grades.length; i++) {
            const from = grades[i];
            const to = grades[i + 1];
            // Get midpoint or base value for coloring
            const colorVal = from + 1;
            const color = getColor(colorVal, theme);

            // Format labels
            let labelText = '';
            if (theme === 'density') {
                labelText = to ? `${from} &ndash; ${to}` : `${from}+`;
            } else if (theme === 'forest') {
                labelText = to ? `${from}% &ndash; ${to}%` : `${from}%+`;
            } else {
                labelText = to ? `${from} &ndash; ${to}` : `${from}+`;
            }

            html += `<div class="legend-item">
                <span class="legend-color-box" style="background:${color}"></span>
                <span>${labelText}</span>
            </div>`;
        }

        legendPanelElement.innerHTML = html;
    };
    legendPanel.update();
    map.addControl(legendPanel);

    const boundaryControlElement = document.createElement('div');
    boundaryControlElement.className = 'ol-control boundary-control-panel';
    boundaryControlElement.innerHTML = `
        <h4>Boundaries</h4>
        <label class="boundary-toggle">
            <input type="checkbox" id="toggle-district-boundary" checked>
            <span class="boundary-swatch district"></span>
            <span>Sankhuwasabha District</span>
        </label>
        <label class="boundary-toggle">
            <input type="checkbox" id="toggle-municipality-boundary" checked>
            <span class="boundary-swatch municipality"></span>
            <span>Khandbari Municipality</span>
        </label>
        <button type="button" class="boundary-zoom-btn" id="zoom-khandbari">Zoom to Khandbari</button>
    `;

    const boundaryControl = new ol.control.Control({ element: boundaryControlElement });
    map.addControl(boundaryControl);

    const districtBoundaryToggle = boundaryControlElement.querySelector('#toggle-district-boundary');
    const municipalityBoundaryToggle = boundaryControlElement.querySelector('#toggle-municipality-boundary');
    const zoomKhandbariButton = boundaryControlElement.querySelector('#zoom-khandbari');

    districtBoundaryToggle.addEventListener('change', (e) => {
        districtBoundaryLayer.setVisible(e.target.checked);
    });

    municipalityBoundaryToggle.addEventListener('change', (e) => {
        municipalityBoundaryLayer.setVisible(e.target.checked);
    });

    let zoomToMunicipalityPending = false;

    function tagSourceFeatures(source, kind) {
        source.getFeatures().forEach(feature => {
            feature.set('featureKind', kind, true);
        });
    }

    function zoomToMunicipality() {
        if (municipalityBoundarySource.getFeatures().length === 0) {
            return;
        }

        const extent = municipalityBoundarySource.getExtent();
        if (!extent.every(Number.isFinite)) {
            return;
        }

        animateToExtent(extent, { maxZoom: 12 });
    }

    zoomKhandbariButton.addEventListener('click', () => {
        if (municipalityBoundarySource.getFeatures().length > 0) {
            zoomToMunicipality();
        } else {
            zoomToMunicipalityPending = true;
        }
    });

    districtBoundarySource.on('featuresloadend', () => {
        tagSourceFeatures(districtBoundarySource, 'district');
        districtBoundaryLayer.changed();
    });

    municipalityBoundarySource.on('featuresloadend', () => {
        tagSourceFeatures(municipalityBoundarySource, 'municipality');
        municipalityBoundaryLayer.changed();
        if (zoomToMunicipalityPending) {
            zoomToMunicipalityPending = false;
            zoomToMunicipality();
        }
    });

    tagSourceFeatures(districtBoundarySource, 'district');
    tagSourceFeatures(municipalityBoundarySource, 'municipality');

    // Prevent map hover/highlight from firing through control overlays
    map.getViewport().querySelectorAll('.ol-control').forEach(control => {
        control.addEventListener('pointerenter', () => {
            pointerOverControl = true;
            setHoveredFeature(null);
        });
        control.addEventListener('pointerleave', () => {
            pointerOverControl = false;
        });
    });

    // ----------------------------------------------------
    // Load GeoJSON and Wire Listeners
    // ----------------------------------------------------

    function fitToProvinces() {
        if (vectorSource.getFeatures().length === 0) {
            return;
        }

        const size = map.getSize();
        if (!size || !size[0] || !size[1]) {
            return;
        }

        const extent = vectorSource.getExtent();
        if (!extent.every(Number.isFinite)) {
            return;
        }

        map.getView().fit(extent, { padding: getResponsivePadding(extent) });
    }

    // Initialize the GeoJSON layer using the global variable `nepalProvincesData`
    // loaded from js/geojson-data.js
    if (typeof nepalProvincesData !== 'undefined') {
        const geojsonFormat = new ol.format.GeoJSON();
        const features = geojsonFormat.readFeatures(nepalProvincesData, {
            dataProjection: 'EPSG:4326',
            featureProjection: 'EPSG:3857'
        });
        features.forEach(feature => feature.set('featureKind', 'province', true));
        vectorSource.addFeatures(features);

        // Auto-center map on the GeoJSON boundaries
        fitToProvinces();
    } else {
        console.error("GeoJSON data not found. Make sure 'js/geojson-data.js' is loaded correctly.");
    }

    // Trigger update when dropdown changes
    themeSelect.addEventListener('change', () => {
        vectorLayer.setStyle(styleFeature);
        vectorLayer.changed();
        legendPanel.update();
    });
});
