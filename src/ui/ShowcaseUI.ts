import * as THREE from 'three';
import {
  CHARON_CANAL_MAP_PTS,
  getSouthCoastMapY,
  getWestCoastMapX,
  MAP_ROADS,
  MAP_WORLD_H,
  MAP_WORLD_W,
  SHOWCASE_STOPS,
  WEST_DOCK_PIERS_MAP,
  worldToMap
} from '../data/n109ShowcaseData';
import {
  AtmosphereMood,
  DioramaCutawayId,
  PinScreenPosition,
  ShowcaseStop,
  StopCategory
} from '../types';

export interface ShowcaseUICallbacks {
  onSelectStop: (stop: ShowcaseStop) => void;
  onToggleMood: (mood: AtmosphereMood) => void;
  onToggleAutoRotate: (enabled: boolean) => void;
  onToggleCutaway: (cutawayId: DioramaCutawayId | null) => void;
  onToggleAudio: () => boolean;
  onCapturePhoto: () => void;
}

type FilterKey = 'all' | StopCategory;

export class ShowcaseUI {
  private activeStop: ShowcaseStop = SHOWCASE_STOPS[0];
  private activeFilter: FilterKey = 'all';
  private mood: AtmosphereMood = 'crimson-moon';
  private autoRotate = true;
  private showPins = true;
  private inCutawayMode = false;
  private cinemaMode = false;
  private showCinemaGrid = false;

  private pinsLayerEl!: HTMLElement;
  private pinElements = new Map<string, HTMLElement>();
  private dockButtons = new Map<string, HTMLButtonElement>();
  private filterButtons = new Map<FilterKey, HTMLButtonElement>();

  private inspectorCardEl!: HTMLElement;
  private inspectorMetaEl!: HTMLElement;
  private inspectorBadgeEl!: HTMLElement;
  private inspectorTitleEl!: HTMLElement;
  private inspectorEnEl!: HTMLElement;
  private inspectorDescEl!: HTMLElement;
  private inspectorHighlightsEl!: HTMLElement;
  private cutawayContainerEl!: HTMLElement;

  private mapCanvas!: HTMLCanvasElement;
  private mapCtx!: CanvasRenderingContext2D;
  private origImgEl!: HTMLImageElement;
  private cinemaGridEl!: HTMLElement;
  private cinemaFlashEl!: HTMLElement;
  private cinemaStopTagEl!: HTMLElement;
  private cinemaGridBtnEl!: HTMLButtonElement;

  constructor(
    private root: HTMLElement,
    private cb: ShowcaseUICallbacks
  ) {
    this.buildDOM();
  }

  private buildDOM(): void {
    this.root.innerHTML = `
      <div class="pins-layer" id="pins-layer"></div>

      <div class="top-header">
        <div class="brand-eyebrow">LOVE AND DEEPSPACE // N109 CARTOGRAPHIC 3D</div>
        <div class="brand-title">N109 区 · 永夜实景与考据地图沙盘</div>
        <div class="gesture-hint">左键旋转 · 右键平移 · 滚轮缩放 · 点击地标锚点或右上角考据地图飞行查看</div>
        <div class="header-controls">
          <button class="pill-btn active" id="btn-overview">全区航拍俯瞰</button>
          <button class="pill-btn" id="btn-vista">血月天际线远景</button>
          <button class="pill-btn" id="btn-mood">光影：猩红血月夜</button>
          <button class="pill-btn active" id="btn-autorotate">自动环绕：开</button>
          <button class="pill-btn active" id="btn-toggle-pins">3D锚点：显</button>
          <button class="pill-btn" id="btn-audio">环境雨声：关</button>
          <button class="pill-btn" id="btn-cinema">2.39:1 电影拍照</button>
        </div>
      </div>

      <div class="mini-map-card">
        <div class="mini-map-stage">
          <canvas id="mini-n109-map" width="252" height="168"></canvas>
          <img src="/linkon_map.jpg" alt="临空市原图" class="mini-orig-img" id="mini-orig-img" />
        </div>
        <div class="mini-map-footer">
          <span>N109 制图坐标 (17 处 Wiki 地标)</span>
          <button class="pill-btn" style="padding:2px 8px;font-size:10.5px;" id="btn-orig-map">临空市原图</button>
        </div>
      </div>

      <div class="inspector-card" id="inspector-card">
        <div class="inspector-meta">
          <span id="ins-subregion"></span>
          <span id="ins-elevation"></span>
        </div>
        <div class="inspector-title-row">
          <div>
            <div class="inspector-title" id="ins-title"></div>
            <div class="inspector-en" id="ins-en"></div>
          </div>
          <button class="pill-btn" style="padding:2px 8px;font-size:10.5px;" id="btn-collapse-ins">收起</button>
        </div>
        <div class="inspector-badge-row">
          <span id="ins-canon-badge" class="canon-badge"></span>
        </div>
        <div class="inspector-body">
          <p class="inspector-desc" id="ins-desc"></p>
          <div class="highlight-tags" id="ins-highlights"></div>
          <div id="ins-cutaway-slot"></div>
        </div>
      </div>

      <div class="dock-wrapper">
        <div class="filter-bar" id="filter-bar"></div>
        <div class="bottom-dock" id="bottom-dock"></div>
      </div>

      <div class="cinema-photo-overlay">
        <div class="cinema-flash" id="cinema-flash"></div>
        <div class="cinema-grid" id="cinema-grid">
          <div class="cg-v cg-v1"></div>
          <div class="cg-v cg-v2"></div>
          <div class="cg-h cg-h1"></div>
          <div class="cg-h cg-h2"></div>
        </div>
        <div class="cinema-bar cinema-bar-top">
          <span>SURVEY ORDER · N109 ZONE</span>
          <span>BLUE HOUR · 2.39:1 ANAMORPHIC</span>
        </div>
        <div class="cinema-bar cinema-bar-bottom">
          <span class="cinema-title-tag" id="cinema-stop-tag">N109 全区航拍俯瞰</span>
          <div class="cinema-actions">
            <button class="pill-btn" id="btn-cinema-grid">三分线：关</button>
            <button class="pill-btn active" id="btn-cinema-shutter">快门保存 PNG</button>
            <button class="pill-btn" id="btn-cinema-exit">退出 (Esc)</button>
          </div>
        </div>
      </div>
    `;

    this.pinsLayerEl = document.getElementById('pins-layer')!;
    this.inspectorCardEl = document.getElementById('inspector-card')!;
    this.inspectorMetaEl = document.getElementById('ins-subregion')!;
    this.inspectorBadgeEl = document.getElementById('ins-canon-badge')!;
    this.inspectorTitleEl = document.getElementById('ins-title')!;
    this.inspectorEnEl = document.getElementById('ins-en')!;
    this.inspectorDescEl = document.getElementById('ins-desc')!;
    this.inspectorHighlightsEl = document.getElementById('ins-highlights')!;
    this.cutawayContainerEl = document.getElementById('ins-cutaway-slot')!;
    this.mapCanvas = document.getElementById('mini-n109-map') as HTMLCanvasElement;
    this.mapCtx = this.mapCanvas.getContext('2d')!;
    this.origImgEl = document.getElementById('mini-orig-img') as HTMLImageElement;
    this.cinemaGridEl = document.getElementById('cinema-grid')!;
    this.cinemaFlashEl = document.getElementById('cinema-flash')!;
    this.cinemaStopTagEl = document.getElementById('cinema-stop-tag')!;
    this.cinemaGridBtnEl = document.getElementById('btn-cinema-grid') as HTMLButtonElement;

    // 分区筛选按钮（同步 n109_city_map.html 的四大分区）
    const filterBarEl = document.getElementById('filter-bar')!;
    const filters: Array<[FilterKey, string]> = [
      ['all', '全部地点 (19)'],
      ['core', '中心城区 (8)'],
      ['charon', '卡戎西南区 (7)'],
      ['onychinus', '暗点北麓 (2)'],
      ['overview', '全景机位 (2)']
    ];
    for (const [fKey, label] of filters) {
      const fBtn = document.createElement('button');
      fBtn.className = `filter-chip ${fKey === this.activeFilter ? 'active' : ''}`;
      fBtn.textContent = label;
      fBtn.addEventListener('click', () => this.setFilter(fKey));
      filterBarEl.appendChild(fBtn);
      this.filterButtons.set(fKey, fBtn);
    }

    // 底部地标导航胶片坞 + 3D 空间悬浮标签
    const dockEl = document.getElementById('bottom-dock')!;
    for (const stop of SHOWCASE_STOPS) {
      const dockBtn = document.createElement('button');
      dockBtn.className = `dock-item ${stop.id === this.activeStop.id ? 'active' : ''}`;
      dockBtn.innerHTML = `<span class="dock-dot" style="background:${stop.accentColor}"></span><span>${stop.name}</span>`;
      dockBtn.addEventListener('click', () => this.selectStop(stop));
      dockEl.appendChild(dockBtn);
      this.dockButtons.set(stop.id, dockBtn);

      if (stop.category !== 'overview') {
        const pin = document.createElement('div');
        pin.className = 'spatial-pin';
        pin.innerHTML = `
          <div class="pin-badge">
            <span class="pin-dot" style="background:${stop.accentColor};color:${stop.accentColor}"></span>
            <span>${stop.name}</span>
          </div>
          <div class="pin-stem"></div>
        `;
        pin.addEventListener('click', (e) => {
          e.stopPropagation();
          this.selectStop(stop);
        });
        this.pinsLayerEl.appendChild(pin);
        this.pinElements.set(stop.id, pin);
      }
    }

    // 顶部控制栏事件绑定
    document.getElementById('btn-overview')!.addEventListener('click', () => {
      this.selectStop(SHOWCASE_STOPS[0]);
    });
    document.getElementById('btn-vista')!.addEventListener('click', () => {
      this.selectStop(SHOWCASE_STOPS[1]);
    });

    document.getElementById('btn-mood')!.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      this.mood = this.mood === 'crimson-moon' ? 'cold-harbor' : 'crimson-moon';
      btn.textContent = this.mood === 'crimson-moon' ? '光影：猩红血月夜' : '光影：深蓝冷雾港';
      this.cb.onToggleMood(this.mood);
    });

    document.getElementById('btn-autorotate')!.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      this.autoRotate = !this.autoRotate;
      btn.classList.toggle('active', this.autoRotate);
      btn.textContent = this.autoRotate ? '自动环绕：开' : '自动环绕：关';
      this.cb.onToggleAutoRotate(this.autoRotate);
    });

    document.getElementById('btn-toggle-pins')!.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      this.showPins = !this.showPins;
      btn.classList.toggle('active', this.showPins);
      btn.textContent = this.showPins ? '3D锚点：显' : '3D锚点：隐';
      this.pinsLayerEl.style.display = this.showPins && !this.inCutawayMode ? 'block' : 'none';
    });

    document.getElementById('btn-audio')!.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      const isPlaying = this.cb.onToggleAudio();
      btn.classList.toggle('active', isPlaying);
      btn.textContent = isPlaying ? '环境雨声：开' : '环境雨声：关';
    });

    const toggleCinema = (force?: boolean) => {
      this.cinemaMode = typeof force === 'boolean' ? force : !this.cinemaMode;
      this.root.classList.toggle('cinema-mode', this.cinemaMode);
      document.getElementById('btn-cinema')!.classList.toggle('active', this.cinemaMode);
    };

    document.getElementById('btn-cinema')!.addEventListener('click', () => toggleCinema());
    document.getElementById('btn-cinema-exit')!.addEventListener('click', () => toggleCinema(false));
    this.cinemaGridBtnEl.addEventListener('click', () => {
      this.showCinemaGrid = !this.showCinemaGrid;
      this.cinemaGridEl.classList.toggle('visible', this.showCinemaGrid);
      this.cinemaGridBtnEl.classList.toggle('active', this.showCinemaGrid);
      this.cinemaGridBtnEl.textContent = this.showCinemaGrid ? '三分线：开' : '三分线：关';
    });
    document.getElementById('btn-cinema-shutter')!.addEventListener('click', () => {
      this.cinemaFlashEl.classList.remove('flashing');
      void this.cinemaFlashEl.offsetWidth;
      this.cinemaFlashEl.classList.add('flashing');
      this.cb.onCapturePhoto();
    });
    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'c' || ev.key === 'C') toggleCinema();
      else if (ev.key === 'Escape' && this.cinemaMode) toggleCinema(false);
    });

    document.getElementById('btn-orig-map')!.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      const vis = this.origImgEl.classList.toggle('visible');
      btn.classList.toggle('active', vis);
      btn.textContent = vis ? '返回制图导航' : '临空市原图';
    });

    document.getElementById('btn-collapse-ins')!.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      const collapsed = this.inspectorCardEl.classList.toggle('collapsed');
      btn.textContent = collapsed ? '展开' : '收起';
    });

    // 点击右上角微缩考据地图任意 POI 直接推进相机！
    this.mapCanvas.addEventListener('click', (ev) => {
      const rect = this.mapCanvas.getBoundingClientRect();
      const sx = ((ev.clientX - rect.left) / rect.width) * this.mapCanvas.width;
      const sy = ((ev.clientY - rect.top) / rect.height) * this.mapCanvas.height;
      let best: ShowcaseStop | null = null;
      let bestD = 12;
      for (const s of SHOWCASE_STOPS) {
        if (s.category === 'overview') continue;
        const [px, py] = this.mapCoordToMiniCanvas(s.mapCoord[0], s.mapCoord[1]);
        const d = Math.hypot(sx - px, sy - py);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      if (best) this.selectStop(best);
    });

    this.renderInspector();
  }

  private setFilter(filter: FilterKey): void {
    this.activeFilter = filter;
    this.filterButtons.forEach((btn, key) => {
      btn.classList.toggle('active', key === filter);
    });
    for (const stop of SHOWCASE_STOPS) {
      const match = filter === 'all' || stop.category === filter;
      const dBtn = this.dockButtons.get(stop.id);
      if (dBtn) {
        dBtn.style.display = match ? 'inline-flex' : 'none';
      }
    }
  }

  public selectStop(stop: ShowcaseStop): void {
    if (this.inCutawayMode) {
      this.inCutawayMode = false;
      this.cb.onToggleCutaway(null);
      this.pinsLayerEl.style.display = this.showPins ? 'block' : 'none';
    }
    this.activeStop = stop;

    this.dockButtons.forEach((btn, id) => {
      btn.classList.toggle('active', id === stop.id);
    });
    this.pinElements.forEach((el, id) => {
      el.classList.toggle('active', id === stop.id);
    });
    document.getElementById('btn-overview')!.classList.toggle('active', stop.id === 'aerial-overview');
    document.getElementById('btn-vista')!.classList.toggle('active', stop.id === 'blood-moon-vista');

    this.renderInspector();
    this.cb.onSelectStop(stop);
  }

  private renderInspector(): void {
    const s = this.activeStop;
    this.inspectorMetaEl.textContent = s.subRegion;
    document.getElementById('ins-elevation')!.textContent = s.elevationTag;
    this.inspectorTitleEl.textContent = s.name;
    this.inspectorEnEl.textContent = s.enName;
    if (this.cinemaStopTagEl) {
      this.cinemaStopTagEl.textContent = `${s.name} · ${s.enName}`;
    }

    if (s.canon) {
      this.inspectorBadgeEl.textContent = '✓ Wiki 明确方位 / 邻接考据';
      this.inspectorBadgeEl.className = 'canon-badge canon-yes';
    } else {
      this.inspectorBadgeEl.textContent = '◌ Wiki 收录地点（街区相对排布）';
      this.inspectorBadgeEl.className = 'canon-badge canon-inferred';
    }

    this.inspectorDescEl.textContent = s.description;
    this.inspectorHighlightsEl.innerHTML = s.highlights
      .map((h) => `<div class="highlight-item">◆ ${h}</div>`)
      .join('');

    this.cutawayContainerEl.innerHTML = '';
    if (s.cutawayId) {
      const btn = document.createElement('button');
      btn.className = 'cutaway-action-btn';
      btn.textContent = this.inCutawayMode
        ? '← 返回 N109 城市航拍实景'
        : '进入室内 3D 微缩剖面沙盘 (360°旋转查看)';
      btn.addEventListener('click', () => {
        this.inCutawayMode = !this.inCutawayMode;
        this.pinsLayerEl.style.display = !this.inCutawayMode && this.showPins ? 'block' : 'none';
        this.cb.onToggleCutaway(this.inCutawayMode ? s.cutawayId! : null);
        this.renderInspector();
      });
      this.cutawayContainerEl.appendChild(btn);
    }
  }

  private mapCoordToMiniCanvas(mx: number, my: number): [number, number] {
    return [
      (mx / MAP_WORLD_W) * this.mapCanvas.width,
      (my / MAP_WORLD_H) * this.mapCanvas.height
    ];
  }

  private drawMiniPolyline(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>): void {
    ctx.beginPath();
    pts.forEach(([mx, my], idx) => {
      const [cx, cy] = this.mapCoordToMiniCanvas(mx, my);
      if (idx === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
  }

  public updateFrame(
    pins: PinScreenPosition[],
    cameraTarget: THREE.Vector3,
    cameraPos: THREE.Vector3
  ): void {
    // 1. 更新 3D 悬浮标签投影与筛选透明度
    if (this.showPins && !this.inCutawayMode) {
      for (const p of pins) {
        const el = this.pinElements.get(p.id);
        if (!el) continue;
        const stopObj = SHOWCASE_STOPS.find((st) => st.id === p.id);
        const filterMatch =
          this.activeFilter === 'all' || (stopObj && stopObj.category === this.activeFilter);

        if (!p.visible || p.distance > 440 || !filterMatch) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        } else {
          const fade = THREE.MathUtils.clamp(1.25 - p.distance / 410, 0.45, 1);
          el.style.opacity = String(fade);
          el.style.pointerEvents = 'auto';
          el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
        }
      }
    }

    // 2. 1:1 实时同步绘制 n109_city_map.html 微缩制图导航面板
    if (!this.origImgEl.classList.contains('visible')) {
      const ctx = this.mapCtx;
      const w = this.mapCanvas.width;
      const h = this.mapCanvas.height;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#0d131d';
      ctx.fillRect(0, 0, w, h);

      // 西港水域与南部海湾
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let my = 0; my <= MAP_WORLD_H; my += 60) {
        const [cx, cy] = this.mapCoordToMiniCanvas(getWestCoastMapX(my), my);
        ctx.lineTo(cx, cy);
      }
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fillStyle = '#071a2b';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let mx = 0; mx <= MAP_WORLD_W; mx += 80) {
        const [cx, cy] = this.mapCoordToMiniCanvas(mx, getSouthCoastMapY(mx));
        ctx.lineTo(cx, cy);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = '#071a2b';
      ctx.fill();
      ctx.stroke();

      // 卡戎运河
      ctx.strokeStyle = '#071a2b';
      ctx.lineWidth = 4.5;
      this.drawMiniPolyline(ctx, CHARON_CANAL_MAP_PTS);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 1;
      this.drawMiniPolyline(ctx, CHARON_CANAL_MAP_PTS);

      // 西区码头四座栈桥
      ctx.fillStyle = '#1e293b';
      for (const [px, py, pw, ph] of WEST_DOCK_PIERS_MAP) {
        const [cx, cy] = this.mapCoordToMiniCanvas(px, py);
        ctx.fillRect(cx, cy, (pw / MAP_WORLD_W) * w, (ph / MAP_WORLD_H) * h);
      }

      // 主干道与临空高架
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.3;
      MAP_ROADS.arterials.forEach((r) => this.drawMiniPolyline(ctx, r));

      ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
      ctx.lineWidth = 1.8;
      MAP_ROADS.expressway.forEach((r) => this.drawMiniPolyline(ctx, r));

      // 索隆中心环岛
      const [rx, ry] = this.mapCoordToMiniCanvas(910, 585);
      ctx.beginPath();
      ctx.arc(rx, ry, 7.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // 全部 17 处 Wiki 地标圆点
      for (const s of SHOWCASE_STOPS) {
        if (s.category === 'overview') continue;
        const [px, py] = this.mapCoordToMiniCanvas(s.mapCoord[0], s.mapCoord[1]);
        const isSel = s.id === this.activeStop.id;
        if (isSel) {
          ctx.beginPath();
          ctx.arc(px, py, 6.5, 0, Math.PI * 2);
          ctx.fillStyle = `${s.accentColor}44`;
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(px, py, isSel ? 3.4 : 2.3, 0, Math.PI * 2);
        ctx.fillStyle = s.accentColor;
        ctx.fill();
      }

      // 实时相机视线投射
      if (!this.inCutawayMode) {
        const [tMx, tMy] = worldToMap(cameraTarget.x, cameraTarget.z);
        const [cMx, cMy] = worldToMap(cameraPos.x, cameraPos.z);
        const [tx, ty] = this.mapCoordToMiniCanvas(tMx, tMy);
        const [cx, cy] = this.mapCoordToMiniCanvas(cMx, cMy);

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(tx, ty, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
