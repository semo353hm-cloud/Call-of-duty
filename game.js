import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'; // not used, but for reference

// --- SETUP ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111122);
scene.fog = new THREE.FogExp2(0x111122, 0.008);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 1.6, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// Lighting
const ambientLight = new THREE.AmbientLight(0x404060);
scene.add(ambientLight);
const dirLight = new THREE.DirectionalLight(0xffffff, 1);
dirLight.position.set(10, 20, 5);
scene.add(dirLight);
const fillLight = new THREE.PointLight(0x4466cc, 0.3);
fillLight.position.set(0, 5, 0);
scene.add(fillLight);

// Ground grid
const gridHelper = new THREE.GridHelper(200, 20, 0x88aaff, 0x335588);
gridHelper.position.y = -0.5;
scene.add(gridHelper);

// Simple arena walls (visual)
const wallMat = new THREE.MeshStandardMaterial({ color: 0x3a6ea5, roughness: 0.7 });
for (let i = -20; i <= 20; i+=20) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 3, 40), wallMat);
    wall.position.set(i, 1, 0);
    scene.add(wall);
    const wallZ = new THREE.Mesh(new THREE.BoxGeometry(40, 3, 1), wallMat);
    wallZ.position.set(0, 1, i);
    scene.add(wallZ);
}

// --- GAME STATE ---
let score = 0;
let wave = 1;
let health = 100;
let gameActive = true;
let enemies = [];
let currentWeapon = 'pistol'; // or 'rifle'
let dayChallengeTarget = 500;   // daily score goal
let dayChallengeCompleted = false;
let username = 'Guest';
let leaderboard = []; // stored in localStorage

// DOM elements
const scoreDiv = document.getElementById('score');
const waveDiv = document.getElementById('wave');
const healthBar = document.getElementById('health-bar');
const weaponInfo = document.getElementById('weapon-info');
const challengeDiv = document.getElementById('challenge');
const leaderboardList = document.getElementById('leaderboard-list');
const loginPanel = document.getElementById('login-panel');
const gameOverDiv = document.getElementById('game-over');
const finalScoreSpan = document.getElementById('final-score');

// --- SOUNDS (simple using AudioContext)---
const AudioContext = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;
function initAudio() {
    if (audioCtx) return;
    audioCtx = new AudioContext();
}
function playShootSound() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.frequency.value = currentWeapon === 'pistol' ? 800 : 400;
    gain.gain.value = 0.2;
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.00001, audioCtx.currentTime + 0.3);
    osc.stop(audioCtx.currentTime + 0.3);
}
function playHitSound() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.frequency.value = 200;
    gain.gain.value = 0.15;
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.00001, audioCtx.currentTime + 0.2);
    osc.stop(audioCtx.currentTime + 0.2);
}
function playGameOverSound() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.frequency.value = 150;
    gain.gain.value = 0.3;
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.00001, audioCtx.currentTime + 1);
    osc.stop(audioCtx.currentTime + 1);
}

// --- WEAPON STATS ---
const weaponStats = {
    pistol: { damage: 34, spread: 0.02, cooldown: 250, color: 0xffaa66 },
    rifle: { damage: 20, spread: 0.05, cooldown: 120, color: 0x66ffaa }
};
let lastShootTime = 0;

// --- ENEMY CLASS ---
class Enemy {
    constructor(x, z, health, reward) {
        this.mesh = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.2, 0.8), new THREE.MeshStandardMaterial({ color: 0xdd3333 }));
        this.mesh.position.set(x, 0, z);
        scene.add(this.mesh);
        this.health = health;
        this.maxHealth = health;
        this.reward = reward;
        this.speed = 2.5 + wave * 0.2;
    }
    update(deltaTime, playerPos) {
        const direction = new THREE.Vector3().subVectors(playerPos, this.mesh.position).normalize();
        this.mesh.position.x += direction.x * this.speed * deltaTime;
        this.mesh.position.z += direction.z * this.speed * deltaTime;
        // Simple rotation to face player
        this.mesh.lookAt(playerPos);
    }
    takeDamage(amount) {
        this.health -= amount;
        if (this.health <= 0) return true;
        return false;
    }
}

// --- SPAWN ENEMIES (based on wave)---
function spawnWave() {
    enemies.forEach(e => scene.remove(e.mesh));
    enemies = [];
    const count = Math.min(3 + Math.floor(wave * 1.2), 15);
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = 12 + Math.random() * 8;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const enemyHealth = Math.floor(30 + wave * 5);
        const reward = 50 + wave * 10;
        enemies.push(new Enemy(x, z, enemyHealth, reward));
    }
}

// --- UPDATE UI ---
function updateUI() {
    scoreDiv.innerText = `SCORE: ${score}`;
    waveDiv.innerText = `WAVE: ${wave}`;
    healthBar.style.width = `${Math.max(0, health)}%`;
    weaponInfo.innerText = currentWeapon === 'pistol' ? '🔫 PISTOL | 1' : '🔫 RIFLE | 2';
    const challengeProgress = Math.min(score, dayChallengeTarget);
    challengeDiv.innerHTML = `⭐ DAY CHALLENGE: ${challengeProgress} / ${dayChallengeTarget} ${dayChallengeCompleted ? '✅ BONUS ACTIVE' : ''}`;
    if (score >= dayChallengeTarget && !dayChallengeCompleted) {
        dayChallengeCompleted = true;
        score += 200; // bonus
        updateUI();
        alert('🔥 DAY CHALLENGE COMPLETED! +200 BONUS 🔥');
    }
}

// --- LEADERBOARD (localStorage)---
function loadLeaderboard() {
    const stored = localStorage.getItem('fps_leaderboard');
    if (stored) leaderboard = JSON.parse(stored);
    else leaderboard = [];
    renderLeaderboard();
}
function saveLeaderboard() {
    localStorage.setItem('fps_leaderboard', JSON.stringify(leaderboard.slice(0, 10)));
}
function addScoreToLeaderboard(name, finalScore) {
    leaderboard.push({ name, score: finalScore, date: new Date().toLocaleDateString() });
    leaderboard.sort((a,b) => b.score - a.score);
    leaderboard = leaderboard.slice(0, 10);
    saveLeaderboard();
    renderLeaderboard();
}
function renderLeaderboard() {
    leaderboardList.innerHTML = '';
    leaderboard.forEach(entry => {
        const li = document.createElement('li');
        li.textContent = `${entry.name}: ${entry.score}`;
        leaderboardList.appendChild(li);
    });
}

// --- GAME OVER ---
function endGame() {
    if (!gameActive) return;
    gameActive = false;
    playGameOverSound();
    finalScoreSpan.innerText = score;
    gameOverDiv.classList.remove('hidden');
    addScoreToLeaderboard(username, score);
    // stop movement/shooting
    document.exitPointerLock();
}

function restartGame() {
    score = 0;
    wave = 1;
    health = 100;
    gameActive = true;
    dayChallengeCompleted = false;
    enemies.forEach(e => scene.remove(e.mesh));
    enemies = [];
    spawnWave();
    updateUI();
    gameOverDiv.classList.add('hidden');
    camera.position.set(0, 1.6, 0);
    // re-lock pointer after short delay
    setTimeout(() => {
        if (gameActive) renderer.domElement.requestPointerLock();
    }, 100);
}

// --- SHOOTING (raycaster)---
function shoot() {
    if (!gameActive) return;
    const now = Date.now();
    const cooldown = weaponStats[currentWeapon].cooldown;
    if (now - lastShootTime < cooldown) return;
    lastShootTime = now;
    playShootSound();

    const raycaster = new THREE.Raycaster();
    const spread = weaponStats[currentWeapon].spread;
    const direction = new THREE.Vector3(0, 0, -1);
    direction.applyEuler(camera.rotation);
    direction.x += (Math.random() - 0.5) * spread;
    direction.y += (Math.random() - 0.5) * spread;
    direction.normalize();
    raycaster.set(camera.position, direction);

    let closestHit = null;
    let closestDist = Infinity;
    for (let enemy of enemies) {
        const box = new THREE.Box3().setFromObject(enemy.mesh);
        const hit = raycaster.ray.intersectBox(box, new THREE.Vector3());
        if (hit) {
            const dist = raycaster.ray.origin.distanceTo(hit);
            if (dist < closestDist) {
                closestDist = dist;
                closestHit = enemy;
            }
        }
    }
    if (closestHit) {
        const damage = weaponStats[currentWeapon].damage;
        const isDead = closestHit.takeDamage(damage);
        playHitSound();
        if (isDead) {
            const idx = enemies.indexOf(closestHit);
            if (idx !== -1) {
                scene.remove(closestHit.mesh);
                enemies.splice(idx, 1);
                score += closestHit.reward;
                updateUI();
            }
        } else {
            // visual flash
            closestHit.mesh.material.color.setHex(0xff8888);
            setTimeout(() => { if(closestHit.mesh) closestHit.mesh.material.color.setHex(0xdd3333); }, 100);
        }
    }
    // recoil effect (camera tilt)
    camera.rotation.x += 0.02;
    setTimeout(() => { camera.rotation.x -= 0.02; }, 50);
}

// --- MOVEMENT CONTROLS ---
const keyState = { w: false, s: false, a: false, d: false };
let moveSpeed = 5.0;
let pitch = 0, yaw = -Math.PI/2;
document.addEventListener('keydown', (e) => {
    if (!gameActive) return;
    switch(e.code) {
        case 'KeyW': keyState.w = true; break;
        case 'KeyS': keyState.s = true; break;
        case 'KeyA': keyState.a = true; break;
        case 'KeyD': keyState.d = true; break;
        case 'Digit1': currentWeapon = 'pistol'; updateUI(); break;
        case 'Digit2': currentWeapon = 'rifle'; updateUI(); break;
        case 'Escape': document.exitPointerLock(); break;
    }
});
document.addEventListener('keyup', (e) => {
    switch(e.code) {
        case 'KeyW': keyState.w = false; break;
        case 'KeyS': keyState.s = false; break;
        case 'KeyA': keyState.a = false; break;
        case 'KeyD': keyState.d = false; break;
    }
});
// Mouse look
document.addEventListener('mousemove', (e) => {
    if (!gameActive || document.pointerLockElement !== renderer.domElement) return;
    const sensitivity = 0.002;
    yaw -= e.movementX * sensitivity;
    pitch -= e.movementY * sensitivity;
    if (pitch > Math.PI/2) pitch = Math.PI/2;
    if (pitch < -Math.PI/2) pitch = -Math.PI/2;
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
});
// Shooting
document.addEventListener('mousedown', (e) => {
    if (e.button === 0 && gameActive && document.pointerLockElement === renderer.domElement) {
        shoot();
    }
});
// Pointer lock
renderer.domElement.addEventListener('click', () => {
    if (gameActive && !loginPanel.classList.contains('hidden')) return;
    renderer.domElement.requestPointerLock();
});

// --- LOGIN ---
document.getElementById('login-btn').addEventListener('click', () => {
    const inputName = document.getElementById('username').value.trim();
    if (inputName !== '') username = inputName;
    else username = 'Guest';
    loginPanel.classList.add('hidden');
    renderer.domElement.requestPointerLock();
    initAudio(); // enable sounds after user interaction
    // start game
    restartGame();
});
// Restart buttons
document.getElementById('restart-btn').addEventListener('click', () => { if(gameActive) restartGame(); else restartGame(); });
document.getElementById('gameover-restart').addEventListener('click', () => restartGame());
document.getElementById('next-level-btn').addEventListener('click', () => {
    if (!gameActive) return;
    wave++;
    spawnWave();
    updateUI();
});

// --- UPDATE LOOP (movement + enemy AI + collision)---
let lastTime = performance.now();
function gameLoop() {
    const now = performance.now();
    let delta = Math.min(0.033, (now - lastTime) / 1000);
    lastTime = now;
    if (gameActive && document.pointerLockElement === renderer.domElement) {
        // movement
        const move = new THREE.Vector3();
        if (keyState.w) move.z -= 1;
        if (keyState.s) move.z += 1;
        if (keyState.a) move.x -= 1;
        if (keyState.d) move.x += 1;
        move.normalize();
        move.applyQuaternion(camera.quaternion);
        move.y = 0;
        camera.position.x += move.x * moveSpeed * delta;
        camera.position.z += move.z * moveSpeed * delta;
        // simple bounds (arena -18..18)
        camera.position.x = Math.min(18, Math.max(-18, camera.position.x));
        camera.position.z = Math.min(18, Math.max(-18, camera.position.z));
        
        // enemy update & collision damage
        for (let i=0; i<enemies.length; i++) {
            const e = enemies[i];
            e.update(delta, camera.position);
            const dist = camera.position.distanceTo(e.mesh.position);
            if (dist < 1.2) {
                health -= 15;
                updateUI();
                scene.remove(e.mesh);
                enemies.splice(i,1);
                i--;
                if (health <= 0) endGame();
                playHitSound();
            }
        }
        // auto wave advance if no enemies left
        if (enemies.length === 0 && gameActive) {
            wave++;
            spawnWave();
            updateUI();
        }
    }
    renderer.render(scene, camera);
    requestAnimationFrame(gameLoop);
}
// Initialize
loadLeaderboard();
spawnWave(); // initial enemies
gameLoop();