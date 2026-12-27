(() => {
  'use strict';
  const canvas = document.getElementById('arena'), ctx = canvas.getContext('2d', { alpha: false });
  const $ = id => document.getElementById(id), held = new Set();
  const ui = { start: $('startScreen'), end: $('endScreen'), pause: $('pauseScreen'), callout: $('fightCallout'), combo: $('comboReadout'), playerHealth: $('playerHealth'), enemyHealth: $('enemyHealth'), playerEnergy: $('playerEnergy'), enemyEnergy: $('enemyEnergy'), timer: $('timer'), status: $('matchStatus') };
  let W = 0, H = 0, dpr = 1, mode = 'menu', last = 0, elapsed = 0, countdown = 0, timeLeft = 90, difficulty = 'rookie';
  let particles = [], texts = [], shake = 0, combo = 0, comboTimer = 0, soundOn = true, audio = null, aiThink = 0;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rand = (a, b) => a + Math.random() * (b - a);
  function makeFighter(kind, x, z) { return { kind, x, z, health: 100, energy: 0, facing: kind === 'volt' ? 1 : -1, action: null, actionTime: 0, actionHit: false, stun: 0, guard: false, dash: 0, dashDir: 1, walk: 0, hurtFlash: 0, aiCooldown: .3 }; }
  const player = makeFighter('volt', .29, .55), enemy = makeFighter('kaiju', .71, .48);
  function resize() { const r = canvas.getBoundingClientRect(); W = r.width; H = r.height; dpr = Math.min(window.devicePixelRatio || 1, 1.5); canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  window.addEventListener('resize', resize, { passive: true }); resize();
  function updateHud() { ui.playerHealth.style.width = `${player.health}%`; ui.enemyHealth.style.width = `${enemy.health}%`; ui.playerEnergy.style.width = `${player.energy}%`; ui.enemyEnergy.style.width = `${enemy.energy}%`; ui.timer.textContent = Math.ceil(timeLeft).toString().padStart(2, '0'); ui.status.textContent = mode === 'fight' ? 'FIGHT' : mode === 'countdown' ? 'GET READY' : mode === 'paused' ? 'PAUSED' : mode === 'menu' ? 'READY?' : 'MATCH END'; if (combo > 1 && comboTimer > 0) { ui.combo.innerHTML = `${combo}<small>HIT COMBO</small>`; ui.combo.style.opacity = '1'; } else ui.combo.style.opacity = '0'; }
  function announce(message) { ui.callout.textContent = message; ui.callout.classList.remove('show'); void ui.callout.offsetWidth; ui.callout.classList.add('show'); }
  function beep(freq = 180, duration = .08, type = 'triangle', volume = .035) { if (!soundOn) return; try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); const osc = audio.createOscillator(), gain = audio.createGain(); osc.type = type; osc.frequency.setValueAtTime(freq, audio.currentTime); osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * .58), audio.currentTime + duration); gain.gain.setValueAtTime(volume, audio.currentTime); gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + duration); osc.connect(gain); gain.connect(audio.destination); osc.start(); osc.stop(audio.currentTime + duration); } catch (_) {} }
  function reset() { Object.assign(player, makeFighter('volt', .29, .55)); Object.assign(enemy, makeFighter('kaiju', .71, .48)); particles = []; texts = []; shake = 0; combo = 0; comboTimer = 0; elapsed = 0; timeLeft = 90; aiThink = .5; mode = 'countdown'; countdown = 3.2; ui.start.classList.add('hidden'); ui.end.classList.add('hidden'); ui.pause.classList.add('hidden'); document.querySelector('.touch-controls').classList.add('active-combat'); ui.status.textContent = 'GET READY'; updateHud(); announce('3'); }
  function burst(x, z, color, count) { const px = x * W, py = H * (.74 + (z - .5) * .17); for (let i = 0; i < count && particles.length < 190; i++) particles.push({ x: px + rand(-10, 10), y: py - rand(25, 75), vx: rand(-150, 150), vy: rand(-180, 80), life: rand(.22, .62), max: .62, size: rand(2, 5), color }); }
  function floatText(x, z, text, color = '#fff') { texts.push({ x: x * W, y: H * (.74 + (z - .5) * .17) - 85, text, color, life: .85 }); }
  function startAttack(f, type) {
    if (mode !== 'fight' || f.stun > 0 || f.action || f.dash > 0) return;
    const cfg = { light: { duration: .34, hitAt: .14, damage: 8, reach: .205, energy: 11 }, heavy: { duration: .62, hitAt: .29, damage: 16, reach: .24, energy: 17 }, special: { duration: .86, hitAt: .42, damage: 30, reach: .43, energy: -100 } };
    if (type === 'special' && f.energy < 100) { floatText(f.x, f.z, 'NEED 100%'); beep(100, .1, 'sawtooth', .018); return; }
    if (type === 'special') { f.energy = 0; burst(f.x, f.z, f.kind === 'volt' ? '#45eef5' : '#ff805b', 14); shake = Math.max(shake, 5); beep(120, .25, 'sawtooth', .05); } else beep(type === 'heavy' ? 105 : 230, type === 'heavy' ? .16 : .07, type === 'heavy' ? 'sawtooth' : 'triangle');
    f.action = { type, ...cfg[type] }; f.actionTime = 0; f.actionHit = false; f.guard = false;
  }
  function doDash(f, direction) { if (mode !== 'fight' || f.stun > 0 || f.action || f.dash > 0) return; f.dash = .24; f.dashDir = direction || f.facing; f.guard = false; burst(f.x, f.z, f.kind === 'volt' ? '#4ce8ec' : '#ff7655', 5); beep(300, .06, 'triangle', .025); }
  function setGuard(f, active) { if (!f.action && f.stun <= 0 && f.dash <= 0) f.guard = active; }
  function takeHit(target, source, attack) {
    if (Math.abs(target.z - source.z) >= .23 || Math.abs(target.x - source.x) > attack.reach + (attack.type === 'special' ? 0 : .035)) return false;
    const blocked = target.guard && target.facing === Math.sign(source.x - target.x), dmg = blocked ? Math.max(2, Math.round(attack.damage * .16)) : attack.damage;
    target.health = clamp(target.health - dmg, 0, 100); source.energy = clamp(source.energy + (attack.type === 'special' ? 0 : attack.energy * (blocked ? .8 : 1)), 0, 100);
    if (!blocked) { target.stun = attack.type === 'heavy' || attack.type === 'special' ? .34 : .22; target.hurtFlash = .2; target.x = clamp(target.x + source.facing * (attack.type === 'heavy' ? .045 : .022), .08, .92); source.energy = clamp(source.energy + 7, 0, 100); } else { target.energy = clamp(target.energy + 13, 0, 100); floatText(target.x, target.z, 'GUARD', '#a8d7e8'); }
    burst((target.x + source.x) / 2, target.z, blocked ? '#d5f7ff' : source.kind === 'volt' ? '#68f8ff' : '#ff966d', blocked ? 8 : 15); shake = Math.max(shake, blocked ? 2 : attack.type === 'heavy' || attack.type === 'special' ? 7 : 4); beep(blocked ? 390 : attack.type === 'heavy' ? 78 : 150, blocked ? .08 : .14, blocked ? 'square' : 'sawtooth', blocked ? .025 : .045);
    if (!blocked && source === player) { combo++; comboTimer = 1.25; } else if (source === enemy) { combo = 0; comboTimer = 0; }
    floatText(target.x, target.z, blocked ? `${dmg}` : `-${dmg}`, blocked ? '#bce6ff' : '#fff'); return true;
  }
  function movePlayer(dt) { if (mode !== 'fight') return; const mx = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0), mz = (held.has('back') ? 1 : 0) - (held.has('forward') ? 1 : 0); if (held.has('guard')) setGuard(player, true); else player.guard = false; if (player.stun > 0 || player.action) return; const speed = player.guard ? .34 : .53; if (mx || mz) { player.x = clamp(player.x + mx * speed * dt, .08, .92); player.z = clamp(player.z + mz * speed * dt, .27, .73); player.walk += dt * 11; } if (mx) player.facing = mx > 0 ? 1 : -1; }
  function updateEnemy(dt) { if (mode !== 'fight' || enemy.stun > 0) return; const dx = player.x - enemy.x, dz = player.z - enemy.z, dist = Math.abs(dx), zdist = Math.abs(dz); enemy.facing = dx >= 0 ? 1 : -1; enemy.aiCooldown -= dt; const cfg = difficulty === 'rookie' ? { think: .62, aggro: .4 } : difficulty === 'veteran' ? { think: .39, aggro: .58 } : { think: .24, aggro: .76 }; if (enemy.action || enemy.dash > 0) return;
    if (enemy.aiCooldown <= 0) { enemy.aiCooldown = rand(cfg.think * .65, cfg.think * 1.35); if (dist < .27 && zdist < .2 && Math.random() < cfg.aggro) { if (enemy.energy >= 100 && dist < .43 && Math.random() < .52) startAttack(enemy, 'special'); else startAttack(enemy, dist < .18 && Math.random() < .66 ? 'light' : 'heavy'); return; } if (dist < .27 && Math.random() < .27) { enemy.guard = true; enemy.aiCooldown = .42; return; } enemy.guard = false; if (dist > .2 && Math.random() < .19) doDash(enemy, enemy.facing); }
    if (!enemy.guard) { if (dist > .17) enemy.x = clamp(enemy.x + Math.sign(dx) * (difficulty === 'nightmare' ? .36 : .29) * dt, .08, .92); if (zdist > .11) enemy.z = clamp(enemy.z + Math.sign(dz) * .24 * dt, .27, .73); enemy.walk += dt * 9; }
  }
  function updateFighter(f, other, dt) { f.stun = Math.max(0, f.stun - dt); f.dash = Math.max(0, f.dash - dt); f.hurtFlash = Math.max(0, f.hurtFlash - dt); if (f.dash > 0) f.x = clamp(f.x + f.dashDir * 1.35 * dt, .08, .92); if (f.action) { f.actionTime += dt; if (!f.actionHit && f.actionTime >= f.action.hitAt) { f.actionHit = true; takeHit(other, f, f.action); } if (f.actionTime >= f.action.duration) f.action = null; } }
  function polygon(points, fill, stroke = '#0a121b', line = 2) { ctx.beginPath(); ctx.moveTo(points[0][0], points[0][1]); for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = line; ctx.stroke(); } }
  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, H * .78); sky.addColorStop(0, '#101927'); sky.addColorStop(.55, '#26313b'); sky.addColorStop(1, '#703e35'); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * .52, H * .55, 6, W * .52, H * .55, H * .54); glow.addColorStop(0, '#ff926233'); glow.addColorStop(1, '#d4532500'); ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H * .78);
    ctx.fillStyle = '#ffb17a'; ctx.globalAlpha = .5; ctx.beginPath(); ctx.arc(W * .78, H * .39, H * .075, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = '#7aa1ad33'; ctx.lineWidth = 2; for (let i = 0; i < 6; i++) { const x = W * (.08 + i * .17); ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (i % 2 ? 10 : -25), H * .48); ctx.stroke(); }
    drawBuildings(); drawFloor();
  }
  function drawBuildings() {
    const horizon = H * .58;
    for (let i = 0; i < 18; i++) { const x = i * W / 17 - 22, bw = W / 18 + 4, bh = H * (.09 + ((i * 37) % 13) / 100); ctx.fillStyle = i % 2 ? '#111d27' : '#17232d'; ctx.fillRect(x, horizon - bh, bw, bh + 12); ctx.fillStyle = i % 3 === 0 ? '#f3875248' : '#43d6dc30'; for (let wy = horizon - bh + 9; wy < horizon - 7; wy += 13) for (let wx = x + 7; wx < x + bw - 3; wx += 13) if ((Math.floor(wx + wy) + i) % 3 !== 0) ctx.fillRect(wx, wy, 4, 5); if (i % 3 === 1) { ctx.fillStyle = '#ff6b46'; ctx.fillRect(x + bw * .68, horizon - bh - 16, 2, 19); ctx.fillRect(x + bw * .68 - 8, horizon - bh - 17, 18, 2); } }
    ctx.fillStyle = '#101821'; ctx.fillRect(0, horizon, W, H * .2); ctx.strokeStyle = '#f0744c44'; ctx.lineWidth = 1; for (let x = 0; x <= W; x += Math.max(55, W / 13)) { ctx.beginPath(); ctx.moveTo(W * .51, H * .54); ctx.lineTo(x, H * .78); ctx.stroke(); }
    for (let i = 0; i < 5; i++) { const y = H * (.57 + i * i * .008); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }
  function drawFloor() {
    const floor = ctx.createLinearGradient(0, H * .58, 0, H); floor.addColorStop(0, '#252c32'); floor.addColorStop(.4, '#171e25'); floor.addColorStop(1, '#090e16'); ctx.fillStyle = floor; ctx.fillRect(0, H * .58, W, H * .42);
    ctx.strokeStyle = '#d76b4930'; ctx.lineWidth = 1; const vx = W * .5, vy = H * .57;
    for (let i = -10; i <= 10; i++) { ctx.beginPath(); ctx.moveTo(vx, vy); ctx.lineTo(vx + i * W * .13, H); ctx.stroke(); }
    for (let i = 0; i < 8; i++) { const t = (i / 8) ** 2, y = vy + (H - vy) * t; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.strokeStyle = '#42dce344'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(W * .5, H * .78, W * .37, H * .07, 0, 0, Math.PI * 2); ctx.stroke(); ctx.strokeStyle = '#f8794d33'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(W * .5, H * .78, W * .25, H * .048, 0, 0, Math.PI * 2); ctx.stroke();
  }
  function drawRobot(f) {
    const px = f.x * W, py = H * (.74 + (f.z - .5) * .17), s = clamp(H / 640, .64, 1.23) * (.8 + f.z * .37), phase = f.action ? f.actionTime / f.action.duration : 0;
    let armSwing = Math.sin(f.walk) * .13, punch = 0; if (f.action) punch = Math.sin(Math.min(1, phase * 1.25) * Math.PI) * (f.action.type === 'heavy' || f.action.type === 'special' ? .88 : .7); if (f.stun > 0) armSwing = .55;
    const p = f.kind === 'volt' ? { main: '#258695', light: '#61e5e6', dark: '#153c4c', trim: '#b6ffff', core: '#ddffff' } : { main: '#a94b38', light: '#ff9a65', dark: '#49272b', trim: '#ffd0a0', core: '#ffe6ad' };
    ctx.save(); ctx.translate(px, py); ctx.scale(s * f.facing, s); ctx.fillStyle = '#02070bb0'; ctx.beginPath(); ctx.ellipse(0, -2, 38, 9, 0, 0, Math.PI * 2); ctx.fill();
    const stride = f.action ? 0 : Math.sin(f.walk) * 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#111922'; ctx.lineWidth = 16; ctx.beginPath(); ctx.moveTo(-11, -32); ctx.lineTo(-15 + stride, -14); ctx.lineTo(-20 + stride, -5); ctx.stroke(); ctx.strokeStyle = p.main; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(-11, -32); ctx.lineTo(-15 + stride, -14); ctx.stroke(); polygon([[-27 + stride,-9],[-8 + stride,-11],[-6 + stride,-3],[-31 + stride,-1]], p.dark, '#101820', 2);
    ctx.strokeStyle = '#111922'; ctx.lineWidth = 16; ctx.beginPath(); ctx.moveTo(10, -32); ctx.lineTo(15 - stride, -14); ctx.lineTo(21 - stride, -5); ctx.stroke(); ctx.strokeStyle = p.light; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(10, -32); ctx.lineTo(15 - stride, -14); ctx.stroke(); polygon([[7 - stride,-11],[27 - stride,-9],[31 - stride,-1],[6 - stride,-3]], p.dark, '#101820', 2);
    ctx.fillStyle = '#121c26'; ctx.beginPath(); ctx.arc(-15 + stride, -14, 5, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(15 - stride, -14, 5, 0, Math.PI * 2); ctx.fill();
    polygon([[-22,-85],[-31,-95],[-30,-111],[-19,-108],[-14,-94]], p.dark, '#101820', 3); ctx.fillStyle = f.kind === 'volt' ? '#47f3f0' : '#ff754e'; ctx.globalAlpha = .8; ctx.fillRect(-28,-105,5,6); ctx.globalAlpha = 1;
    polygon([[-18,-87],[-24,-77],[-19,-43],[-12,-34],[14,-34],[22,-45],[24,-76],[16,-88]], p.main, '#0b121a', 3); polygon([[-19,-81],[-13,-74],[-12,-42],[-18,-47]], p.dark, null); polygon([[14,-81],[20,-75],[17,-48],[12,-43]], p.light, null);
    polygon([[-12,-70],[0,-77],[13,-69],[11,-52],[0,-46],[-11,-52]], '#152a35', '#82e3e1', 1.4); ctx.shadowColor = p.core; ctx.shadowBlur = 12; ctx.fillStyle = p.core; ctx.beginPath(); ctx.moveTo(-5,-67); ctx.lineTo(0,-71); ctx.lineTo(6,-66); ctx.lineTo(4,-56); ctx.lineTo(-1,-52); ctx.lineTo(-6,-58); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#101923'; ctx.beginPath(); ctx.arc(0,-96,17,0,Math.PI*2); ctx.fill(); polygon([[-14,-102],[-9,-113],[7,-114],[15,-105],[13,-92],[4,-86],[-9,-89],[-15,-96]], p.light, '#101923', 3); polygon([[-9,-101],[-4,-107],[8,-106],[11,-101],[4,-97],[-7,-98]], '#101923', '#111923', 1); ctx.shadowColor = p.core; ctx.shadowBlur = 9; ctx.fillStyle = p.core; ctx.fillRect(2,-103,8,3); ctx.shadowBlur = 0;
    ctx.strokeStyle = '#101923'; ctx.lineWidth = 15; ctx.beginPath(); ctx.moveTo(-18,-70); ctx.lineTo(-31,-55); ctx.lineTo(-38,-38); ctx.stroke(); ctx.strokeStyle = p.main; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(-18,-70); ctx.lineTo(-31,-55); ctx.stroke();
    ctx.strokeStyle = '#101923'; ctx.lineWidth = 15; ctx.beginPath(); ctx.moveTo(18,-70); ctx.lineTo(31 + punch * 33,-57); ctx.lineTo(41 + punch * 42,-43); ctx.stroke(); ctx.strokeStyle = f.kind === 'volt' ? p.light : p.main; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(18,-70); ctx.lineTo(31 + punch * 33,-57); ctx.stroke();
    polygon([[31 + punch * 33,-62],[46 + punch * 42,-57],[49 + punch * 42,-38],[35 + punch * 33,-34],[28 + punch * 33,-44]], f.kind === 'volt' ? p.light : p.main, '#101923', 2);
    if (f.guard) { ctx.strokeStyle = f.kind === 'volt' ? '#90ffff99' : '#ffb18a99'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(15,-60,46,-.9,1.1); ctx.stroke(); }
    if (f.hurtFlash > 0) { ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = f.hurtFlash * 3; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0,-72,30,52,0,0,Math.PI*2); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; }
    ctx.restore();
    if (f.dash > 0) { ctx.globalAlpha = f.dash / .24 * .25; ctx.fillStyle = f.kind === 'volt' ? '#52f3f2' : '#ff8061'; ctx.beginPath(); ctx.ellipse(px - f.dashDir * 38, py - 58, 55, 82, 0, 0, Math.PI*2); ctx.fill(); ctx.globalAlpha = 1; }
  }
  function drawEffects() {
    for (const p of particles) { ctx.globalAlpha = clamp(p.life / p.max, 0, 1); ctx.fillStyle = p.color; ctx.fillRect(p.x - p.size/2, p.y - p.size/2, p.size, p.size); }
    ctx.globalAlpha = 1;
    for (const t of texts) { ctx.globalAlpha = clamp(t.life * 1.8, 0, 1); ctx.font = '800 16px Rajdhani, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = t.color; ctx.shadowColor = '#000'; ctx.shadowBlur = 5; ctx.fillText(t.text, t.x, t.y); }
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  }
  function endMatch(winner) {
    if (mode === 'ended') return;
    mode = 'ended'; held.clear(); document.querySelector('.touch-controls').classList.remove('active-combat'); ui.end.classList.remove('hidden');
    const playerWon = winner === player;
    $('resultTitle').innerHTML = playerWon ? 'VICTORY<span class="title-period">.</span>' : 'DEFEAT<span class="title-period">.</span>';
    $('resultText').textContent = playerWon ? `You dismantled KAIJU MK-II on ${difficulty.toUpperCase()} protocol.` : 'Recalibrate. The forge remembers every failure.';
    announce(playerWon ? 'VICTORY' : 'DEFEAT'); beep(playerWon ? 440 : 70, .5, 'triangle', .055);
  }
  function update(dt) {
    elapsed += dt;
    if (mode === 'countdown') {
      countdown -= dt;
      if (countdown > 2.1) announce('3'); else if (countdown > 1.1) announce('2'); else if (countdown > .15) announce('1');
      else if (countdown > -.02) { mode = 'fight'; announce('FIGHT'); beep(520, .18, 'square', .04); }
      else if (countdown <= -.6) ui.callout.classList.remove('show');
    } else if (mode === 'fight') {
      timeLeft -= dt;
      movePlayer(dt); updateEnemy(dt); updateFighter(player, enemy, dt); updateFighter(enemy, player, dt);
      if (player.health <= 0) endMatch(enemy); else if (enemy.health <= 0) endMatch(player); else if (timeLeft <= 0) endMatch(player.health >= enemy.health ? player : enemy);
    }
    comboTimer -= dt; if (comboTimer <= 0) combo = 0;
    for (let i = particles.length - 1; i >= 0; i--) { const p = particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 380 * dt; p.vx *= Math.pow(.4, dt); if (p.life <= 0) particles.splice(i,1); }
    for (let i = texts.length - 1; i >= 0; i--) { const t = texts[i]; t.life -= dt; t.y -= 38 * dt; if (t.life <= 0) texts.splice(i,1); }
    shake = Math.max(0, shake - dt * 18); updateHud();
  }
  function render() {
    ctx.save(); if (shake > 0) ctx.translate(rand(-shake,shake),rand(-shake,shake));
    drawBackground();
    const fighters = player.z <= enemy.z ? [player, enemy] : [enemy, player]; fighters.forEach(drawRobot); drawEffects(); ctx.restore();
  }
  function loop(now) { const dt = Math.min(.033, (now - last) / 1000 || 0); last = now; if (mode !== 'paused') update(dt); render(); requestAnimationFrame(loop); }

  const keyMap = { ArrowLeft:'left', KeyA:'left', ArrowRight:'right', KeyD:'right', ArrowUp:'forward', KeyW:'forward', ArrowDown:'back', KeyS:'back', KeyL:'guard', Space:'dash' };
  window.addEventListener('keydown', e => { if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(e.code)) e.preventDefault(); if (e.code === 'Escape') { togglePause(); return; } if (mode !== 'fight') return; if (keyMap[e.code]) { if (keyMap[e.code] === 'dash') doDash(player, held.has('left') ? -1 : held.has('right') ? 1 : player.facing); else held.add(keyMap[e.code]); } if (e.code === 'KeyJ') startAttack(player,'light'); if (e.code === 'KeyK') startAttack(player,'heavy'); if (e.code === 'KeyI') startAttack(player,'special'); });
  window.addEventListener('keyup', e => { if (keyMap[e.code]) held.delete(keyMap[e.code]); });
  window.addEventListener('blur', () => { held.clear(); if (mode === 'fight') togglePause(); });
  function togglePause() { if (mode === 'fight') { mode = 'paused'; held.clear(); document.querySelector('.touch-controls').classList.remove('active-combat'); ui.pause.classList.remove('hidden'); } else if (mode === 'paused') { mode = 'fight'; document.querySelector('.touch-controls').classList.add('active-combat'); ui.pause.classList.add('hidden'); } }
  document.querySelectorAll('.difficulty').forEach(b => b.addEventListener('click', () => { document.querySelectorAll('.difficulty').forEach(x => x.classList.remove('active')); b.classList.add('active'); difficulty = b.dataset.level; }));
  $('startButton').addEventListener('click', () => reset()); $('rematchButton').addEventListener('click', () => reset()); $('resumeButton').addEventListener('click', () => { mode = 'fight'; ui.pause.classList.add('hidden'); });
  $('quitButton').addEventListener('click', () => { mode = 'menu'; held.clear(); document.querySelector('.touch-controls').classList.remove('active-combat'); ui.pause.classList.add('hidden'); ui.start.classList.remove('hidden'); ui.end.classList.add('hidden'); Object.assign(player, makeFighter('volt',.29,.55)); Object.assign(enemy, makeFighter('kaiju',.71,.48)); updateHud(); });
  $('soundButton').addEventListener('click', () => { soundOn = !soundOn; $('soundButton').querySelector('span').textContent = soundOn ? 'SOUND ON' : 'SOUND OFF'; if (soundOn) beep(300,.08); });
  document.querySelector('.brand').addEventListener('click', e => { e.preventDefault(); if (mode === 'fight' || mode === 'paused') togglePause(); });
  document.querySelectorAll('[data-hold]').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); held.add(b.dataset.hold); }));
  document.querySelectorAll('[data-hold]').forEach(b => { const release = () => held.delete(b.dataset.hold); b.addEventListener('pointerup',release); b.addEventListener('pointercancel',release); b.addEventListener('lostpointercapture',release); });
  document.querySelectorAll('[data-action]').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); const a = b.dataset.action; if (a === 'dash') doDash(player, held.has('left') ? -1 : held.has('right') ? 1 : player.facing); else startAttack(player,a); }));
  requestAnimationFrame(loop);
})();
