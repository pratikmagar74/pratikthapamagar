const noBtn = document.getElementById("noBtn");
const yesBtn = document.getElementById("yesBtn");
const card = document.getElementById("questionCard");
const congrats = document.getElementById("congrats");
const heartsBg = document.getElementById("heartsBg");

const HEART_EMOJIS = ["❤️", "💖", "💕", "💘", "💗", "💓", "💞"];
const rand = (min, max) => Math.random() * (max - min) + min;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/* ---------- floating background hearts ---------- */
for (let i = 0; i < 26; i++) {
  const heart = document.createElement("span");
  heart.className = "bg-heart";
  heart.textContent = pick(HEART_EMOJIS);
  heart.style.left = `${rand(-2, 98)}vw`;
  heart.style.fontSize = `${rand(14, 36)}px`;
  heart.style.animationDuration = `${rand(9, 18)}s`;
  heart.style.animationDelay = `${rand(-18, 0)}s`;
  heartsBg.appendChild(heart);
}

/* ---------- the runaway "No" button ---------- */
let translateX = 0;
let translateY = 0;
let lastFlee = 0;
let mouseX = window.innerWidth / 2;
let mouseY = window.innerHeight / 2;

document.addEventListener("mousemove", (event) => {
  mouseX = event.clientX;
  mouseY = event.clientY;
});

function rectsOverlap(a, b, padding) {
  return !(
    a.right < b.left - padding ||
    a.left > b.right + padding ||
    a.bottom < b.top - padding ||
    a.top > b.bottom + padding
  );
}

function flee() {
  const now = performance.now();
  if (now - lastFlee < 220) return;
  lastFlee = now;

  const rect = noBtn.getBoundingClientRect();
  const width = rect.width;
  const height = rect.height;
  const pad = 20;
  const maxX = Math.max(pad, window.innerWidth - width - pad);
  const maxY = Math.max(pad, window.innerHeight - height - pad);
  const yesRect = yesBtn.getBoundingClientRect();

  let targetX = rect.left;
  let targetY = rect.top;

  for (let attempt = 0; attempt < 40; attempt++) {
    const x = rand(pad, maxX);
    const y = rand(pad, maxY);
    targetX = x;
    targetY = y;

    const farFromMouse =
      Math.hypot(x + width / 2 - mouseX, y + height / 2 - mouseY) > 160;
    const candidate = { left: x, top: y, right: x + width, bottom: y + height };

    if (farFromMouse && !rectsOverlap(candidate, yesRect, 24)) break;
  }

  translateX += targetX - rect.left;
  translateY += targetY - rect.top;

  noBtn.style.transform = `translate(${translateX}px, ${translateY}px) rotate(${rand(-10, 10)}deg)`;
}

noBtn.addEventListener("mouseenter", flee);
noBtn.addEventListener("mousemove", flee);
noBtn.addEventListener("click", (event) => {
  event.preventDefault();
  flee();
});
noBtn.addEventListener(
  "touchstart",
  (event) => {
    event.preventDefault();
    flee();
  },
  { passive: false }
);

/* ---------- yes! ---------- */
yesBtn.addEventListener("click", () => {
  card.classList.add("hide");
  window.setTimeout(() => {
    card.style.display = "none";
    congrats.classList.add("show");
    burstHearts();
  }, 420);
});

function burstHearts() {
  for (let i = 0; i < 36; i++) {
    const heart = document.createElement("span");
    heart.className = "burst-heart";
    heart.textContent = pick(HEART_EMOJIS);

    const angle = rand(0, Math.PI * 2);
    const distance = rand(
      140,
      Math.min(window.innerWidth, window.innerHeight) * 0.55
    );

    heart.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
    heart.style.setProperty("--dy", `${Math.sin(angle) * distance}px`);
    heart.style.fontSize = `${rand(16, 42)}px`;
    heart.style.animationDelay = `${rand(0, 0.35)}s`;

    document.body.appendChild(heart);
    heart.addEventListener("animationend", () => heart.remove());
  }
}
