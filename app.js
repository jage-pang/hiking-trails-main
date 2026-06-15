/* =============================================
   徒步路线记录 App v2.0
   ============================================= */

// ---- State ----
let trails = [];
let currentSort = 'date';
let sortAsc = false;
let map = null;
let mapMarkers = [];
let myLocation = null;       // { lat, lng, name }
let myLocationMarker = null;
let distanceLines = [];

// ---- Init ----
document.addEventListener('DOMContentLoaded', () => {
  loadData();
  loadMyLocation();
  initTabs();
  renderList();
  renderMap();
  updateStats();
  updateTabBadge();
  updateHomeBtn();
});

// ---- Data Persistence ----
function loadData() {
  try {
    const raw = localStorage.getItem('hiking-trails');
    if (raw) trails = JSON.parse(raw);
    else trails = [];
  } catch (e) { trails = []; }
  trails = trails.map(t => ({
    id: t.id || Date.now().toString(36) + Math.random().toString(36).slice(2,5),
    name: t.name || '',
    location: t.location || '',
    distance: t.distance || 0,
    duration: t.duration || '',
    transit: t.transit || '',
    difficulty: t.difficulty || 3,
    scenery: t.scenery || 3,
    notes: t.notes || '',
    visited: !!t.visited,
    createdAt: t.createdAt || Date.now(),
    visitedAt: t.visitedAt || null,
    lat: typeof t.lat === 'number' ? t.lat : null,
    lng: typeof t.lng === 'number' ? t.lng : null,
  }));
}

function saveData() {
  localStorage.setItem('hiking-trails', JSON.stringify(trails));
  updateStats();
  updateTabBadge();
  renderList();  // 距离会变
}

// ---- My Location ----
function loadMyLocation() {
  try {
    const raw = localStorage.getItem('my-location');
    if (raw) myLocation = JSON.parse(raw);
  } catch (e) { myLocation = null; }
}

function saveMyLocation() {
  if (myLocation) {
    localStorage.setItem('my-location', JSON.stringify(myLocation));
  } else {
    localStorage.removeItem('my-location');
  }
  updateHomeBtn();
  renderList();
  updateMapMarkerMyLocation();
  updateMapDistanceLines();
}

function updateHomeBtn() {
  const status = document.getElementById('home-status');
  const clearBtn = document.getElementById('btn-clear-home');
  if (status) {
    status.textContent = myLocation
      ? `📍 我的位置: ${escHtml(myLocation.name)}`
      : '📍 未设置，去地图点击设置或手动输入';
  }
  if (clearBtn) {
    clearBtn.style.display = myLocation ? 'block' : 'none';
  }
}

function setMyLocation(lat, lng, name) {
  myLocation = { lat, lng, name: name || `${lat.toFixed(4)}, ${lng.toFixed(4)}` };
  saveMyLocation();
  showToast('📍 已设置出发位置');
}

function clearMyLocation() {
  myLocation = null;
  saveMyLocation();
  showToast('📍 已清除出发位置');
}

// 地图瓦片回退：高德瓦片加载失败时自动换 OSM
function trySwitchTileOSM(oldLayer, m) {
  try {
    m.removeLayer(oldLayer);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(m);
    showToast('🗺️ 已切换至全球地图源');
  } catch(e) { /* ignore */ }
}

// ---- Haversine Distance ----
function calcDistance(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2) ** 2
          + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180)
          * Math.sin(dLng/2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function distFromMe(t) {
  if (!myLocation || typeof t.lat !== 'number' || typeof t.lng !== 'number') return null;
  return calcDistance(myLocation.lat, myLocation.lng, t.lat, t.lng);
}

function formatDist(km) {
  if (km === null || km === undefined) return '';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 100) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

// ---- Tab System ----
function initTabs() {
  const nav = document.createElement('nav');
  nav.id = 'tab-nav';
  nav.innerHTML = `
    <button class="tab-btn active" data-tab="list">
      <span class="tab-icon">📋</span>路线
      <span id="badge-list" class="tab-badge"></span>
    </button>
    <button class="tab-btn" data-tab="map"><span class="tab-icon">🗺️</span>地图</button>
    <button class="tab-btn" data-tab="stats"><span class="tab-icon">📊</span>统计</button>
    <button class="tab-btn" data-tab="settings"><span class="tab-icon">⚙️</span>设置</button>
  `;
  document.body.appendChild(nav);

  nav.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
}

function switchTab(tab) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.toggle('active', c.id === `tab-${tab}`));
  if (tab === 'map') setTimeout(() => map && map.invalidateSize(), 100);
}

function updateTabBadge() {
  const unvisited = trails.filter(t => !t.visited).length;
  const badge = document.getElementById('badge-list');
  if (unvisited > 0) {
    badge.textContent = unvisited;
    badge.style.cssText = 'position:absolute;top:-2px;right:-6px;background:#e53935;color:#fff;font-size:10px;padding:1px 5px;border-radius:8px;font-weight:700;';
  } else {
    badge.textContent = '';
  }
}

// ---- CRUD ----
function showForm(trailId) {
  document.getElementById('form-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';
  const form = document.getElementById('trail-form');
  form.reset();
  document.getElementById('trail-id').value = '';

  if (trailId) {
    const t = trails.find(x => x.id === trailId);
    if (!t) return;
    document.getElementById('form-title').textContent = '编辑路线';
    document.getElementById('trail-id').value = t.id;
    document.getElementById('input-name').value = t.name;
    document.getElementById('input-location').value = t.location;
    document.getElementById('input-distance').value = t.distance;
    document.getElementById('input-duration').value = t.duration || '';
    document.getElementById('input-transit').value = t.transit || '';
    document.getElementById('input-difficulty').value = t.difficulty;
    document.getElementById('input-scenery').value = t.scenery;
    document.getElementById('input-notes').value = t.notes || '';
    document.getElementById('input-visited').checked = t.visited;
  } else {
    document.getElementById('form-title').textContent = '添加路线';
  }
}

function closeForm(e) {
  if (e && e.target !== e.currentTarget) return;
  document.getElementById('form-overlay').classList.remove('open');
  document.body.style.overflow = '';
  window._pendingLat = null;
  window._pendingLng = null;
}

function saveTrail(e) {
  e.preventDefault();
  const id = document.getElementById('trail-id').value;
  const data = {
    name: document.getElementById('input-name').value.trim(),
    location: document.getElementById('input-location').value.trim(),
    distance: parseFloat(document.getElementById('input-distance').value) || 0,
    duration: document.getElementById('input-duration').value.trim(),
    transit: document.getElementById('input-transit').value.trim(),
    difficulty: parseInt(document.getElementById('input-difficulty').value),
    scenery: parseInt(document.getElementById('input-scenery').value),
    notes: document.getElementById('input-notes').value.trim(),
    visited: document.getElementById('input-visited').checked,
  };

  if (!data.name || !data.location) {
    showToast('请填写名称和地点');
    return;
  }

  if (id) {
    const idx = trails.findIndex(t => t.id === id);
    if (idx === -1) return;
    const old = trails[idx];
    if (data.visited && !old.visited) data.visitedAt = Date.now();
    else if (!data.visited) data.visitedAt = null;
    else data.visitedAt = old.visitedAt;
    data.createdAt = old.createdAt;
    data.lat = old.lat;
    data.lng = old.lng;
    data.id = id;
    trails[idx] = data;
    showToast('✅ 已更新');
  } else {
    data.id = Date.now().toString(36) + Math.random().toString(36).slice(2,5);
    data.createdAt = Date.now();
    data.visitedAt = data.visited ? Date.now() : null;
    data.lat = window._pendingLat || null;
    data.lng = window._pendingLng || null;
    window._pendingLat = null;
    window._pendingLng = null;
    trails.unshift(data);
    showToast('✅ 已添加');
  }

  saveData();
  renderList();
  updateMapMarkers();
  closeForm();
}

// ---- List ----
function renderList() {
  const query = (document.getElementById('search-input').value || '').toLowerCase();
  const filter = document.getElementById('filter-status').value;

  let filtered = trails.filter(t => {
    const diffLabels = ['','轻松','较易','中等','较难','困难'];
    const sceneLabels = ['','一般','不错','好','很美','绝美'];
    const haystack = [
      t.name, t.location, t.notes, t.duration, t.transit,
      t.visited ? '去过了' : '想去',
      diffLabels[t.difficulty] || '',
      sceneLabels[t.scenery] || '',
      '难度' + t.difficulty, '风景' + t.scenery,
      t.distance + 'km', t.distance + '公里',
    ].join(' ').toLowerCase();
    const match = !query || haystack.includes(query);
    if (filter === 'visited' && !t.visited) return false;
    if (filter === 'unvisited' && t.visited) return false;
    return match;
  });

  // 计算距我距离并缓存
  filtered.forEach(t => { t._dist = distFromMe(t); });

  filtered.sort((a, b) => {
    let cmp = 0;
    switch (currentSort) {
      case 'name': cmp = a.name.localeCompare(b.name); break;
      case 'date': cmp = (a.createdAt || 0) - (b.createdAt || 0); break;
      case 'rating': cmp = (a.scenery || 0) - (b.scenery || 0); break;
      case 'distance': cmp = (a.distance || 0) - (b.distance || 0); break;
      case 'fromme':
        const da = a._dist !== null ? a._dist : Infinity;
        const db = b._dist !== null ? b._dist : Infinity;
        cmp = da - db;
        break;
    }
    return sortAsc ? cmp : -cmp;
  });

  const container = document.getElementById('trail-list');
  container.innerHTML = '';

  if (filtered.length === 0) {
    document.getElementById('empty-state').classList.add('show');
    return;
  }
  document.getElementById('empty-state').classList.remove('show');

  filtered.forEach(t => {
    const d = t._dist;
    const distStr = d !== null ? formatDist(d) : null;
    const card = document.createElement('div');
    card.className = `trail-card ${t.visited ? 'visited' : 'unvisited'}`;
    let metaHtml = `
      <span class="meta-dist">${t.distance} km</span>
      ${t.duration ? `<span class="meta-time">${escHtml(t.duration)}</span>` : ''}
      ${t.transit ? `<span class="meta-transit">${escHtml(t.transit)}</span>` : ''}
    `;
    if (distStr) {
      metaHtml += `<span class="meta-fromme">🚗距我 ${distStr}</span>`;
    }
    card.innerHTML = `
      <div class="trail-card-header">
        <div class="trail-name">${escHtml(t.name)}</div>
        <span class="trail-badge ${t.visited ? 'badge-visited' : 'badge-unvisited'}">
          ${t.visited ? '✅ 去过' : '⏳ 想去'}
        </span>
      </div>
      <div class="trail-location">${escHtml(t.location)}</div>
      <div class="trail-meta">
        ${metaHtml}
        <span class="meta-diff">${'★'.repeat(t.difficulty)}${'☆'.repeat(5-t.difficulty)}</span>
        <span class="meta-scenery">${'★'.repeat(t.scenery)}${'☆'.repeat(5-t.scenery)}</span>
      </div>
    `;
    card.addEventListener('click', () => showDetail(t.id));
    container.appendChild(card);
  });
}

function setSort(s) {
  if (currentSort === s) sortAsc = !sortAsc;
  else { currentSort = s; sortAsc = false; }
  document.querySelectorAll('.sort-btn').forEach(b => b.classList.toggle('active', b.dataset.sort === s));
  renderList();
}

// ---- Detail ----
function showDetail(id) {
  const t = trails.find(x => x.id === id);
  if (!t) return;
  document.getElementById('form-overlay').classList.remove('open');
  document.getElementById('detail-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';

  const d = distFromMe(t);
  const distStr = d !== null ? formatDist(d) : null;

  document.getElementById('detail-title').textContent = escHtml(t.name);
  document.getElementById('detail-body').innerHTML = `
    ${t.notes ? `<div class="detail-notes">${escHtml(t.notes)}</div>` : ''}
    <div class="detail-row"><span class="detail-label">📍 地点</span><span class="detail-value">${escHtml(t.location)}</span></div>
    ${distStr ? `<div class="detail-row" style="background:#f0f7f0;border-radius:8px;padding:8px 0;"><span class="detail-label">🚗 距我</span><span class="detail-value" style="color:#2e7d32;font-size:16px;">${distStr}</span></div>` : ''}
    <div class="detail-row"><span class="detail-label">📏 路线长度</span><span class="detail-value">${t.distance} km</span></div>
    ${t.duration ? `<div class="detail-row"><span class="detail-label">⏱️ 预计用时</span><span class="detail-value">${escHtml(t.duration)}</span></div>` : ''}
    ${t.transit ? `<div class="detail-row"><span class="detail-label">🚗 出发路程</span><span class="detail-value">${escHtml(t.transit)}</span></div>` : ''}
    <div class="detail-row"><span class="detail-label">📊 难度</span><span class="detail-value detail-stars">${'★'.repeat(t.difficulty)}${'☆'.repeat(5-t.difficulty)}</span></div>
    <div class="detail-row"><span class="detail-label">🏞️ 风景</span><span class="detail-value detail-stars">${'★'.repeat(t.scenery)}${'☆'.repeat(5-t.scenery)}</span></div>
    <div class="detail-row"><span class="detail-label">✅ 状态</span><span class="detail-value">${t.visited ? '已去过' : '未去过'}</span></div>
    ${t.visitedAt ? `<div class="detail-row"><span class="detail-label">📅 去过日期</span><span class="detail-value">${formatDate(t.visitedAt)}</span></div>` : ''}
    <div class="detail-row"><span class="detail-label">📅 记录时间</span><span class="detail-value">${formatDate(t.createdAt)}</span></div>
    <div class="detail-actions">
      <button class="btn-edit" onclick="editFromDetail('${t.id}')">✏️ 编辑</button>
      ${typeof t.lat === 'number' && typeof t.lng === 'number'
        ? `<button class="btn-route" onclick="navigateToTrail('${t.id}')">🗺️ 导航</button>`
        : ''
      }
      ${t.visited
        ? `<button class="btn-unvisit" onclick="toggleVisited('${t.id}')">↩️ 标记未去</button>`
        : `<button class="btn-visit" onclick="toggleVisited('${t.id}')">✅ 标记去过</button>`
      }
      <button class="btn-delete" onclick="deleteTrail('${t.id}')">🗑️ 删除</button>
    </div>
  `;
}

function closeDetail(e) {
  if (e && e.target !== e.currentTarget) return;
  document.getElementById('detail-overlay').classList.remove('open');
  document.body.style.overflow = '';
}

function editFromDetail(id) {
  closeDetail();
  showForm(id);
}

function toggleVisited(id) {
  const t = trails.find(x => x.id === id);
  if (!t) return;
  t.visited = !t.visited;
  t.visitedAt = t.visited ? Date.now() : null;
  saveData();
  updateMapMarkers();
  showDetail(id);
  showToast(t.visited ? '✅ 标记为已去过' : '↩️ 标记为未去过');
}

function deleteTrail(id) {
  if (!confirm('确定删除这条路线吗？')) return;
  trails = trails.filter(t => t.id !== id);
  saveData();
  updateMapMarkers();
  closeDetail();
  showToast('🗑️ 已删除');
}

// ---- Map ----
function renderMap() {
  const mapEl = document.getElementById('map');
  if (!mapEl) return;

  map = L.map('map', {
    center: [34.0, 108.0],
    zoom: 4,
    zoomControl: true,
    attributionControl: false,
  });

  // 国内优先用高德瓦片，检测到加载失败自动换 OSM
  let tileUrl = 'https://webrd01.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}';
  let tileAttr = '&copy; 高德地图';
  // 如果请求被拒（出国等情况），回退到 OSM
  const tileLayer = L.tileLayer(tileUrl, {
    maxZoom: 18,
    attribution: tileAttr,
  }).addTo(map);

  // 检测瓦片加载失败：3秒后如果一张都没加载成功，切到 OSM
  let tileLoadedCount = 0;
  let tileSwitched = false;
  tileLayer.on('tileload', () => { tileLoadedCount++; });
  tileLayer.on('tileerror', () => {
    if (!tileSwitched && tileLoadedCount === 0) {
      tileSwitched = true;
      trySwitchTileOSM(tileLayer, map);
    }
  });
  // 3秒兜底检查（有些环境下 tileerror 不触发）
  setTimeout(() => {
    if (!tileSwitched && tileLoadedCount === 0) {
      tileSwitched = true;
      trySwitchTileOSM(tileLayer, map);
    }
  }, 3000);

  updateMapMarkerMyLocation();
  updateMapMarkers();
  updateMapDistanceLines();

  // Click on map → add trail / set home
  map.on('click', (e) => {
    const { lat, lng } = e.latlng;
    const popupContent = `
      <div style="min-width:190px;text-align:center;">
        <div style="font-size:12px;color:#888;margin-bottom:6px;">
          ${lat.toFixed(4)}, ${lng.toFixed(4)}
        </div>
        <button onclick="mapPopupAddHere(${lat}, ${lng})"
          style="margin:2px 0;padding:6px 16px;width:100%;background:#2e7d32;color:#fff;border:none;border-radius:8px;font-size:14px;cursor:pointer;">
          ➕ 在此添加路线
        </button>
        <button onclick="mapPopupSetHome(${lat}, ${lng})"
          style="margin:2px 0;padding:6px 16px;width:100%;background:#1565c0;color:#fff;border:none;border-radius:8px;font-size:14px;cursor:pointer;">
          📍 设为我的位置
        </button>
        <button onclick="planRouteTo(${lat}, ${lng})"
          style="margin:2px 0;padding:6px 16px;width:100%;background:#e65100;color:#fff;border:none;border-radius:8px;font-size:14px;cursor:pointer;">
          🗺️ 规划路线到此处
        </button>
      </div>
    `;
    L.popup().setLatLng(e.latlng).setContent(popupContent).openOn(map);
  });
}

function mapPopupAddHere(lat, lng) {
  map.closePopup();
  document.getElementById('input-name').value = '';
  document.getElementById('input-location').value = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  document.getElementById('input-distance').value = '';
  document.getElementById('input-duration').value = '';
  document.getElementById('input-transit').value = '';
  document.getElementById('input-notes').value = '';
  document.getElementById('input-visited').checked = false;
  document.getElementById('trail-id').value = '';
  document.getElementById('form-title').textContent = '添加路线';
  document.getElementById('form-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';
  window._pendingLat = lat;
  window._pendingLng = lng;
}

function mapPopupSetHome(lat, lng) {
  map.closePopup();
  const name = prompt('给这个位置起个名字（如"北京朝阳"）：', `${lat.toFixed(4)}, ${lng.toFixed(4)}`);
  if (name !== null) {
    setMyLocation(lat, lng, name);
    updateMapMarkerMyLocation();
    updateMapDistanceLines();
    renderList();
  }
}

function updateMapMarkerMyLocation() {
  if (!map) return;
  if (myLocationMarker) {
    map.removeLayer(myLocationMarker);
    myLocationMarker = null;
  }
  if (myLocation && typeof myLocation.lat === 'number') {
    const icon = L.divIcon({
      html: '<div style="background:#1565c0;border:3px solid #fff;border-radius:50%;width:18px;height:18px;box-shadow:0 2px 6px rgba(0,0,0,.4);"></div>',
      iconSize: [18, 18],
      className: '',
    });
    myLocationMarker = L.marker([myLocation.lat, myLocation.lng], { icon }).addTo(map);
    myLocationMarker.bindPopup(`
      <div style="text-align:center;">
        <b>📍 我的位置</b><br>
        ${escHtml(myLocation.name)}
        <br><button onclick="clearMyLocation()"
          style="margin-top:6px;padding:4px 12px;background:#eee;color:#555;border:none;border-radius:6px;cursor:pointer;">
          清除
        </button>
      </div>
    `);
  }
}

function updateMapMarkers() {
  if (!map) return;
  mapMarkers.forEach(m => map.removeLayer(m));
  mapMarkers = [];

  trails.forEach(t => {
    if (typeof t.lat === 'number' && typeof t.lng === 'number') {
      const color = t.visited ? '#2e7d32' : '#ff8f00';
      const marker = L.circleMarker([t.lat, t.lng], {
        radius: 10,
        fillColor: color,
        color: '#fff',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9,
      }).addTo(map);

      const d = distFromMe(t);
      const distStr = d !== null ? `<br>🚗 距我 ${formatDist(d)}` : '';

      marker.bindPopup(`
        <div style="font-size:14px;line-height:1.6;min-width:180px;">
          <b>${escHtml(t.name)}</b><br>
          📍 ${escHtml(t.location)}<br>
          📏 ${t.distance} km ${t.visited ? '✅ 已去' : '⏳ 想去'}${distStr}
          <br><button onclick="showDetailFromMap('${t.id}')"
            style="margin-top:6px;padding:4px 12px;background:#2e7d32;color:#fff;border:none;border-radius:6px;cursor:pointer;width:100%;">
            查看详情 →
          </button>
          <button onclick="planRouteTo(${t.lat}, ${t.lng});map.closePopup();"
            style="margin-top:4px;padding:4px 12px;background:#e65100;color:#fff;border:none;border-radius:6px;cursor:pointer;width:100%;">
            🗺️ 导航到此处
          </button>
        </div>
      `, { maxWidth: 240 });
      mapMarkers.push(marker);
    }
  });

  // 自动缩放适配所有标记 + 我的位置
  const allPoints = [];
  if (myLocation && typeof myLocation.lat === 'number') allPoints.push([myLocation.lat, myLocation.lng]);
  mapMarkers.forEach(m => allPoints.push(m.getLatLng()));

  if (allPoints.length > 0) {
    const bounds = L.latLngBounds(allPoints);
    if (allPoints.length === 1) {
      map.setView(allPoints[0], 10);
    } else {
      map.fitBounds(bounds.pad(0.15));
    }
  }
}

function updateMapDistanceLines() {
  if (!map) return;
  distanceLines.forEach(l => map.removeLayer(l));
  distanceLines = [];

  if (!myLocation || typeof myLocation.lat !== 'number') return;

  trails.forEach(t => {
    if (typeof t.lat === 'number' && typeof t.lng === 'number') {
      const d = distFromMe(t);
      if (d === null) return;
      const line = L.polyline(
        [[myLocation.lat, myLocation.lng], [t.lat, t.lng]],
        {
          color: d < 10 ? '#2e7d32' : d < 50 ? '#ff8f00' : '#e53935',
          weight: 1.5,
          opacity: 0.4,
          dashArray: '5, 8',
        }
      ).addTo(map);
      // 悬浮显示距离
      line.bindTooltip(formatDist(d), { permanent: false, direction: 'center', className: 'dist-tooltip' });
      distanceLines.push(line);
    }
  });
}

function showDetailFromMap(id) {
  showDetail(id);
}

// ---- Stats ----
function updateStats() {
  const total = trails.length;
  const visited = trails.filter(t => t.visited).length;
  const totalDist = trails.reduce((s, t) => s + (t.distance || 0), 0);
  const avgRating = visited > 0
    ? (trails.filter(t => t.visited).reduce((s, t) => s + (t.scenery || 0), 0) / visited).toFixed(1)
    : 0;
  const visitedDist = trails.filter(t => t.visited).reduce((s, t) => s + (t.distance || 0), 0);

  document.getElementById('stat-total').textContent = total;
  document.getElementById('stat-visited').textContent = `${visited}`;
  document.getElementById('stat-distance').textContent = totalDist.toFixed(1);
  document.getElementById('stat-avg-rating').textContent = avgRating;

  const distances = trails.map(t => t.distance).filter(d => d > 0);
  if (distances.length > 0) {
    document.getElementById('stat-longest').textContent = `${Math.max(...distances)} km`;
    document.getElementById('stat-shortest').textContent = `${Math.min(...distances)} km`;
    document.getElementById('stat-avg-dist').textContent = `${(distances.reduce((a,b)=>a+b,0)/distances.length).toFixed(1)} km`;
  } else {
    document.getElementById('stat-longest').textContent = '—';
    document.getElementById('stat-shortest').textContent = '—';
    document.getElementById('stat-avg-dist').textContent = '—';
  }

  const timeSum = trails.reduce((s, t) => {
    if (!t.duration) return s;
    const m = t.duration.match(/(\d+\.?\d*)\s*小?时/);
    if (m) return s + parseFloat(m[1]);
    return s;
  }, 0);
  document.getElementById('stat-total-time').textContent = timeSum > 0 ? `约${timeSum.toFixed(1)}小时` : '—';
  document.getElementById('stat-visited-pct').textContent = total > 0 ? `${(visited/total*100).toFixed(0)}%` : '—';

  // difficulty chart
  const diffCount = [0, 0, 0, 0, 0];
  trails.forEach(t => { if (t.difficulty >= 1 && t.difficulty <= 5) diffCount[t.difficulty-1]++; });
  const diffMax = Math.max(...diffCount, 1);
  const colors = ['#66bb6a','#9ccc65','#ffca28','#ffa726','#ef5350'];
  const labels = ['轻松','较易','中等','较难','困难'];
  const chart = document.getElementById('difficulty-chart');
  chart.innerHTML = diffCount.map((c, i) => {
    const pct = (c / diffMax * 100);
    return `<div style="flex:1;height:100%;background:${colors[i]};width:${pct}%;min-width:${c > 0 ? '8px' : '0'};border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:10px;color:#fff;font-weight:600;overflow:hidden;" title="${labels[i]}: ${c}条">${c > 0 ? c : ''}</div>`;
  }).join('');
}

// ---- Settings ----
function exportData() {
  if (trails.length === 0) { showToast('暂无数据可导出'); return; }
  const payload = { version: 2, exportedAt: new Date().toISOString(), trails };
  if (myLocation) payload.myLocation = myLocation;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `徒步路线_${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('📤 已导出');
}

function importData() {
  document.getElementById('import-file').click();
}

function handleImport(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const data = JSON.parse(ev.target.result);
      const imported = data.trails || (Array.isArray(data) ? data : []);
      if (!imported.length) { showToast('❌ 无效数据'); return; }
      const count = imported.length;
      imported.forEach(nt => {
        nt.id = Date.now().toString(36) + Math.random().toString(36).slice(2,5);
        nt.createdAt = nt.createdAt || Date.now();
        nt.visitedAt = nt.visited ? (nt.visitedAt || Date.now()) : null;
      });
      trails = [...imported, ...trails];
      // 如果有我的位置也导入
      if (data.myLocation && data.myLocation.lat) {
        myLocation = data.myLocation;
        saveMyLocation();
      }
      saveData();
      updateMapMarkers();
      showToast(`📥 已导入 ${count} 条路线`);
    } catch (err) {
      showToast('❌ 导入失败：文件格式错误');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

function clearAllData() {
  if (!confirm('确定清除所有数据？此操作不可恢复！')) return;
  if (!confirm('再次确认：真的要删除所有路线数据吗？')) return;
  trails = [];
  saveData();
  updateMapMarkers();
  closeDetail();
  showToast('🗑️ 已清除所有数据');
}

// ---- My Location Modal ----
function showHomeForm() {
  document.getElementById('home-form-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';
  if (myLocation) {
    document.getElementById('home-lat').value = myLocation.lat.toFixed(6);
    document.getElementById('home-lng').value = myLocation.lng.toFixed(6);
    document.getElementById('home-name').value = myLocation.name;
  } else {
    document.getElementById('home-lat').value = '';
    document.getElementById('home-lng').value = '';
    document.getElementById('home-name').value = '';
  }
}

function closeHomeForm(e) {
  if (e && e.target !== e.currentTarget) return;
  document.getElementById('home-form-overlay').classList.remove('open');
  document.body.style.overflow = '';
}

function saveHomeForm(e) {
  e.preventDefault();
  const lat = parseFloat(document.getElementById('home-lat').value);
  const lng = parseFloat(document.getElementById('home-lng').value);
  const name = document.getElementById('home-name').value.trim() || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  if (isNaN(lat) || isNaN(lng)) {
    showToast('❌ 请输入有效的经纬度');
    return;
  }
  setMyLocation(lat, lng, name);
  updateMapMarkerMyLocation();
  updateMapDistanceLines();
  renderList();
  closeHomeForm();
}

function locateByGPS() {
  if (!navigator.geolocation) {
    showToast('❌ 设备不支持 GPS');
    return;
  }
  showToast('📍 正在定位...');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      document.getElementById('home-lat').value = lat.toFixed(6);
      document.getElementById('home-lng').value = lng.toFixed(6);
      const name = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      document.getElementById('home-name').value = name;
      showToast(`📍 定位成功: ${lat.toFixed(4)}, ${lng.toFixed(4)}`);
    },
    () => showToast('❌ 定位失败，请手动输入'),
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

// ---- Sample Data ----
function loadSamples() {
  if (trails.length > 0) {
    if (!confirm('加载示例会追加到现有路线中，继续吗？')) return;
  }
  const samples = [
    { name: '香山公园-鬼见愁', location: '北京海淀', distance: 7.5, duration: '3小时', transit: '地铁西郊线30分钟', difficulty: 3, scenery: 4, notes: '经典路线，秋季红叶季人很多。建议工作日早上去。', visited: true, visitedAt: Date.now() - 86400000 * 30, lat: 39.9906, lng: 116.1957 },
    { name: '西湖环湖徒步', location: '杭州西湖', distance: 10.5, duration: '4小时', transit: '地铁1号线龙翔桥站', difficulty: 2, scenery: 5, notes: '平路为主，风景极佳。苏堤春晓、断桥残雪都很美。', visited: true, lat: 30.2591, lng: 120.1461 },
    { name: '长城慕田峪段', location: '北京怀柔', distance: 8.0, duration: '4小时', transit: '市区开车1.5小时', difficulty: 4, scenery: 5, notes: '建议早去，下午人少。台阶较多，注意膝盖。', visited: false, lat: 40.4294, lng: 116.5705 },
    { name: '峨眉山金顶', location: '四川峨眉山', distance: 16.0, duration: '1-2天', transit: '成都动车1小时到峨眉山站', difficulty: 5, scenery: 5, notes: '可坐缆车上山，徒步下山。云海日出绝美。', visited: false, lat: 29.5197, lng: 103.3368 },
    { name: '梅里雪山雨崩村', location: '云南德钦', distance: 12.0, duration: '6-8小时', transit: '丽江开车5小时', difficulty: 5, scenery: 5, notes: '高海拔徒步，需注意高原反应。神瀑和冰湖两条路线。', visited: false, lat: 28.3959, lng: 98.7514 },
    { name: '杭州十里琅珰', location: '杭州西湖西', distance: 5.5, duration: '2小时', transit: '公交至龙井村', difficulty: 2, scenery: 4, notes: '茶田中的休闲徒步，全程石板路。适合带家人。', visited: true, lat: 30.2253, lng: 120.1132 },
    { name: '虎跳峡高路徒步', location: '云南丽江', distance: 22.0, duration: '2天', transit: '丽江开车2小时', difficulty: 4, scenery: 5, notes: '世界十大经典徒步路线之一，悬崖路段需注意安全。途中可住Halfway客栈。', visited: false, lat: 27.1851, lng: 100.1541 },
    { name: '青城山前山', location: '四川都江堰', distance: 6.0, duration: '3-4小时', transit: '成都地铁2号线+公交，约1.5小时', difficulty: 3, scenery: 4, notes: '道教名山，植被茂密。前山看人文，后山看自然。', visited: true, lat: 30.8981, lng: 103.5756 },
  ];
  const now = Date.now();
  samples.forEach((s, i) => {
    s.id = 'sample_' + Date.now().toString(36) + '_' + i;
    s.createdAt = now - (samples.length - i) * 86400000;
    trails.unshift(s);
  });
  saveData();
  updateMapMarkers();
  showToast(`📦 已加载 ${samples.length} 条示例`);
}

// ---- Helpers ----
function escHtml(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

function formatDate(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove('show'), 2200);
}

// ---- Keyboard shortcuts ----
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeForm();
    closeDetail();
    closeHomeForm();
  }
});


// ---- Route Planning ----
let routeData = null;
let routeLine = null;
let routeStartMarker = null;
let routeEndMarker = null;

async function planRouteTo(destLat, destLng, profile) {
  profile = profile || 'driving';
  if (!myLocation || typeof myLocation.lat !== 'number') {
    showToast('⚠️ 请先在设置中设置"我的位置"');
    return;
  }
  map.closePopup();
  showToast('🗺️ 正在规划路线...');

  const profileLabels = { driving: '🚗 驾车', walking: '🚶 步行', cycling: '🚲 骑行' };

  // Try OSRM online API first
  try {
    const url = 'https://router.project-osrm.io/route/v1/' + profile + '/' + myLocation.lng + ',' + myLocation.lat + ';' + destLng + ',' + destLat + '?overview=full&geometries=geojson';
    const resp = await fetch(url, { signal: AbortSignal.timeout(5000) });
    const data = await resp.json();

    if (data.code === 'Ok' && data.routes && data.routes.length) {
      const route = data.routes[0];
      const distanceKm = route.distance / 1000;
      const durationMin = Math.round(route.duration / 60);

      clearRoute();
      const coords = route.geometry.coordinates.map(function(c) { return [c[1], c[0]]; });
      routeLine = L.polyline(coords, {
        color: '#e65100', weight: 4, opacity: 0.85,
      }).addTo(map);

      routeStartMarker = L.circleMarker([myLocation.lat, myLocation.lng], {
        radius: 7, fillColor: '#1565c0', color: '#fff', weight: 2, fillOpacity: 1,
      }).addTo(map);
      routeStartMarker.bindTooltip('📍 起点', { permanent: true, direction: 'top' });

      let destName = destLat.toFixed(4) + ', ' + destLng.toFixed(4);
      var existingTrail = trails.find(function(t) {
        return typeof t.lat === 'number' && typeof t.lng === 'number' &&
          Math.abs(t.lat - destLat) < 0.01 && Math.abs(t.lng - destLng) < 0.01;
      });
      if (existingTrail) destName = existingTrail.name;

      routeEndMarker = L.marker([destLat, destLng]).addTo(map);
      routeEndMarker.bindTooltip('🏁 ' + destName, { permanent: true, direction: 'top' });

      var bounds = L.latLngBounds(coords);
      map.fitBounds(bounds.pad(0.1));

      routeData = { distance: distanceKm, duration: durationMin, lat: destLat, lng: destLng, estimated: false };
      showRouteInfo(distanceKm, durationMin, destLat, destLng, profile, false);
      showToast('✅ 路线规划完成: ' + distanceKm.toFixed(1) + ' km');
      return;
    }
  } catch (_) {
    // OSRM failed, fall through to straight-line estimate
  }

  // Fallback: calculate straight-line distance (Haversine) - always works, no API needed
  try {
    clearRoute();
    var R = profile === 'walking' ? 5 : profile === 'cycling' ? 15 : 50;
    var dLat = (destLat - myLocation.lat) * Math.PI / 180;
    var dLng = (destLng - myLocation.lng) * Math.PI / 180;
    var a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(myLocation.lat * Math.PI / 180) * Math.cos(destLat * Math.PI / 180) *
            Math.sin(dLng/2) * Math.sin(dLng/2);
    var distKm = 2 * 6371 * Math.asin(Math.sqrt(a));

    // Estimate duration based on profile
    var speedKmph = { driving: 50, walking: 5, cycling: 15 };
    var estDurationMin = Math.round((distKm / (speedKmph[profile] || 50)) * 60);

    // Draw straight dashed line
    routeLine = L.polyline(
      [[myLocation.lat, myLocation.lng], [destLat, destLng]], {
      color: '#e65100', weight: 3, opacity: 0.6, dashArray: '8, 8',
    }).addTo(map);

    routeStartMarker = L.circleMarker([myLocation.lat, myLocation.lng], {
      radius: 7, fillColor: '#1565c0', color: '#fff', weight: 2, fillOpacity: 1,
    }).addTo(map);
    routeStartMarker.bindTooltip('📍 起点', { permanent: true, direction: 'top' });

    routeEndMarker = L.marker([destLat, destLng]).addTo(map);
    routeEndMarker.bindTooltip('🏁 ' + (destLat.toFixed(4) + ', ' + destLng.toFixed(4)), { permanent: true, direction: 'top' });

    var allPts = [[myLocation.lat, myLocation.lng], [destLat, destLng]];
    var fitBounds = L.latLngBounds(allPts);
    map.fitBounds(fitBounds.pad(0.15));

    routeData = { distance: distKm, duration: estDurationMin, lat: destLat, lng: destLng, estimated: true };
    showRouteInfo(distKm, estDurationMin, destLat, destLng, profile, true);
    showToast('📏 在线规划不可用，已用直线距离估算: ' + distKm.toFixed(1) + ' km');
  } catch (err) {
    showToast('❌ 路线规划失败: ' + err.message);
  }
}

function clearRoute() {
  if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
  if (routeStartMarker) { map.removeLayer(routeStartMarker); routeStartMarker = null; }
  if (routeEndMarker) { map.removeLayer(routeEndMarker); routeEndMarker = null; }
  routeData = null;
  var panel = document.getElementById('route-info');
  if (panel) panel.style.display = 'none';
}

function showRouteInfo(dist, duration, lat, lng, profile, estimated) {
  var panel = document.getElementById('route-info');
  if (!panel) return;

  var durationStr = duration >= 60
    ? Math.floor(duration/60) + '小时' + (duration%60) + '分钟'
    : duration + '分钟';

  var profileLabels = { driving: '🚗 驾车', walking: '🚶 步行', cycling: '🚲 骑行' };
  var speedLabels = { driving: '50km/h', walking: '5km/h', cycling: '15km/h' };
  var estBadge = estimated
    ? '<div style="margin-bottom:10px;padding:6px 10px;background:#fff8e1;border-radius:8px;font-size:12px;color:#e65100;text-align:center;">📌 在线规划不可用，直线距离估算（虚线）</div>'
    : '';

  panel.querySelector('#route-info-body').innerHTML = estBadge +
    '<div class="route-stat">' +
      '<span class="route-stat-label">总距离</span>' +
      '<span class="route-stat-value">' + dist.toFixed(1) + ' km' + (estimated ? ' (估算)' : '') + '</span>' +
    '</div>' +
    '<div class="route-stat">' +
      '<span class="route-stat-label">预计用时</span>' +
      '<span class="route-stat-value">' + durationStr + (estimated ? ' (估算)' : '') + '</span>' +
    '</div>' +
    '<div class="route-stat">' +
      '<span class="route-stat-label">方式</span>' +
      '<span class="route-stat-value">' + (profileLabels[profile] || '🚗 驾车') + ' ' + (speedLabels[profile] || '') + '</span>' +
    '</div>' +
    '<div class="route-profile-toggle">' +
      '<button class="route-profile-btn' + (profile==='driving'?' active':'') + '" onclick="planRouteTo(' + lat + ', ' + lng + ', \'driving\')">🚗 驾车</button>' +
      '<button class="route-profile-btn' + (profile==='walking'?' active':'') + '" onclick="planRouteTo(' + lat + ', ' + lng + ', \'walking\')">🚶 步行</button>' +
      '<button class="route-profile-btn' + (profile==='cycling'?' active':'') + '" onclick="planRouteTo(' + lat + ', ' + lng + ', \'cycling\')">🚲 骑行</button>' +
    '</div>' +
    '<button onclick="saveRouteFromRoute()" class="route-save-btn">➕ 保存为路线</button>';
  panel.style.display = 'block';
}

function navigateToTrail(id) {
  var t = trails.find(function(x) { return x.id === id; });
  if (!t || typeof t.lat !== 'number') return;
  closeDetail();
  switchTab('map');
  setTimeout(function() {
    planRouteTo(t.lat, t.lng);
    updateMapMarkers();
  }, 300);
}

function saveRouteFromRoute() {
  if (!routeData) return;
  map.closePopup();
  document.getElementById('input-name').value = '';
  document.getElementById('input-location').value = routeData.lat.toFixed(4) + ', ' + routeData.lng.toFixed(4);
  document.getElementById('input-distance').value = routeData.distance.toFixed(1);
  document.getElementById('input-duration').value = routeData.duration >= 60
    ? Math.floor(routeData.duration/60) + '小时' + (routeData.duration%60) + '分钟'
    : routeData.duration + '分钟';
  document.getElementById('input-transit').value = routeData.distance.toFixed(1) + '公里驾车';
  document.getElementById('input-notes').value = '';
  document.getElementById('input-visited').checked = false;
  document.getElementById('trail-id').value = '';
  document.getElementById('form-title').textContent = '添加路线';
  document.getElementById('form-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';
  window._pendingLat = routeData.lat;
  window._pendingLng = routeData.lng;
}

// ---- Service Worker ----
if (window.location.protocol.startsWith('http') && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
