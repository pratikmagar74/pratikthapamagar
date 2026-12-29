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
        [79.5, 25.0, 89.0, 31.5],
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
    let pointerOverControl = false;
    const styleCache = {};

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

        const hovered = feature === hoveredFeature;
        const color = getColor(value, theme);
        const cacheKey = `${color}|${hovered ? 'hover' : 'default'}`;

        if (!styleCache[cacheKey]) {
            styleCache[cacheKey] = new ol.style.Style({
                fill: new ol.style.Fill({
                    color: hexToRgba(color, hovered ? 0.9 : 0.8)
                }),
                stroke: new ol.style.Stroke({
                    color: hovered ? '#0f172a' : '#ffffff',
                    width: hovered ? 3 : 1.5,
                    lineDash: hovered ? undefined : [3, 3]
                }),
                zIndex: hovered ? 1 : 0
            });
        }

        return styleCache[cacheKey];
    }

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

    // Initialize Map centered on Nepal
    const map = new ol.Map({
        target: 'map',
        layers: [
            basemaps.light,
            basemaps.dark,
            basemaps.satellite,
            vectorLayer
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
    // Mouse Event Listeners for Map Features
    // ----------------------------------------------------

    function getFeatureProperties(feature) {
        return {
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
        return map.forEachFeatureAtPixel(pixel, feature => feature, {
            layerFilter: layer => layer === vectorLayer,
            hitTolerance: 2
        });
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
        infoPanel.update(feature ? getFeatureProperties(feature) : undefined);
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
        const feature = getFeatureAtPixel(evt.pixel);
        if (!feature) {
            return;
        }
        const geometry = feature.getGeometry();
        if (geometry) {
            map.getView().fit(geometry.getExtent());
        }
    });

    // ----------------------------------------------------
    // Custom Control Panels (Floating Panels)
    // ----------------------------------------------------

    // 1. Info Panel Control (Top-Right)
    const infoPanelElement = document.createElement('div');
    infoPanelElement.className = 'ol-control map-info-panel';

    const infoPanel = new ol.control.Control({ element: infoPanelElement });
    infoPanel.update = function (props) {
        infoPanelElement.innerHTML = '<h4>Province Statistics</h4>' + (props ?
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
            </table>` : '<div class="info-tip">Hover over a province to view spatial statistics</div>');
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

        map.getView().fit(extent, { padding: fitPadding });
    }

    // Initialize the GeoJSON layer using the global variable `nepalProvincesData`
    // loaded from js/geojson-data.js
    if (typeof nepalProvincesData !== 'undefined') {
        const geojsonFormat = new ol.format.GeoJSON();
        const features = geojsonFormat.readFeatures(nepalProvincesData, {
            dataProjection: 'EPSG:4326',
            featureProjection: 'EPSG:3857'
        });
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
