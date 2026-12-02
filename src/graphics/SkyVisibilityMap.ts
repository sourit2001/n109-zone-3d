import * as THREE from 'three';

const GRID_RES = 256;
const WORLD_MIN_X = -320;
const WORLD_MIN_Z = -240;
const WORLD_SIZE_X = 640;
const WORLD_SIZE_Z = 480;

/**
 * 借鉴 `Blue Hour` 的 `skyvis.json` 天空可见度遮蔽场：
 * 离线统计全城楼宇高度栅格并烘焙 8 方向天际线遮蔽度，供地面、路网与摩天楼底部立面实时采样，
 * 以极低开销做出高楼峡谷压暗、十字路口与开阔广场通透的自然天光层次。
 */
export class SkyVisibilityMap {
  private heightGrid = new Float32Array(GRID_RES * GRID_RES);
  private rgba = new Uint8Array(GRID_RES * GRID_RES * 4);
  public readonly bounds = new THREE.Vector4(
    WORLD_MIN_X,
    WORLD_MIN_Z,
    WORLD_SIZE_X,
    WORLD_SIZE_Z
  );
  public readonly texture: THREE.DataTexture;

  constructor() {
    this.rgba.fill(255);
    this.texture = new THREE.DataTexture(
      this.rgba,
      GRID_RES,
      GRID_RES,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.needsUpdate = true;
  }

  public registerBuilding(
    wx: number,
    wz: number,
    width: number,
    depth: number,
    height: number
  ): void {
    const hw = Math.max(width * 0.5, 2.5);
    const hd = Math.max(depth * 0.5, 2.5);
    const gx0 = Math.max(
      0,
      Math.floor(((wx - hw - WORLD_MIN_X) / WORLD_SIZE_X) * GRID_RES)
    );
    const gx1 = Math.min(
      GRID_RES - 1,
      Math.ceil(((wx + hw - WORLD_MIN_X) / WORLD_SIZE_X) * GRID_RES)
    );
    const gz0 = Math.max(
      0,
      Math.floor(((wz - hd - WORLD_MIN_Z) / WORLD_SIZE_Z) * GRID_RES)
    );
    const gz1 = Math.min(
      GRID_RES - 1,
      Math.ceil(((wz + hd - WORLD_MIN_Z) / WORLD_SIZE_Z) * GRID_RES)
    );

    for (let z = gz0; z <= gz1; z++) {
      const row = z * GRID_RES;
      for (let x = gx0; x <= gx1; x++) {
        const idx = row + x;
        if (height > this.heightGrid[idx]) {
          this.heightGrid[idx] = height;
        }
      }
    }
  }

  public bake(): void {
    const cellW = WORLD_SIZE_X / GRID_RES;
    const cellH = WORLD_SIZE_Z / GRID_RES;
    const rawVis = new Float32Array(GRID_RES * GRID_RES);
    const dirs: Array<[number, number, number]> = [
      [1, 0, cellW],
      [-1, 0, cellW],
      [0, 1, cellH],
      [0, -1, cellH],
      [1, 1, Math.hypot(cellW, cellH)],
      [-1, 1, Math.hypot(cellW, cellH)],
      [1, -1, Math.hypot(cellW, cellH)],
      [-1, -1, Math.hypot(cellW, cellH)]
    ];
    const radii = [2, 5, 10, 18, 28];

    for (let z = 0; z < GRID_RES; z++) {
      for (let x = 0; x < GRID_RES; x++) {
        const idx = z * GRID_RES + x;
        const baseH = this.heightGrid[idx] * 0.12;
        let dirSum = 0;

        for (let d = 0; d < dirs.length; d++) {
          const [dx, dz, stepDist] = dirs[d];
          let maxTan = 0;
          for (let r = 0; r < radii.length; r++) {
            const rad = radii[r];
            const sx = x + dx * rad;
            const sz = z + dz * rad;
            if (sx < 0 || sx >= GRID_RES || sz < 0 || sz >= GRID_RES) continue;
            const occH = this.heightGrid[sz * GRID_RES + sx];
            if (occH > baseH) {
              const tanA = (occH - baseH) / (rad * stepDist);
              if (tanA > maxTan) maxTan = tanA;
            }
          }
          dirSum += maxTan;
        }

        const avgMaxTan = dirSum / dirs.length;
        rawVis[idx] = THREE.MathUtils.clamp(1.0 - avgMaxTan / 2.2, 0.16, 1.0);
      }
    }

    // 3x3 柔和模糊滤波，让街角到建筑峡谷的阴影自然过渡
    for (let z = 0; z < GRID_RES; z++) {
      for (let x = 0; x < GRID_RES; x++) {
        let sum = 0;
        let count = 0;
        for (let oz = -1; oz <= 1; oz++) {
          const nz = z + oz;
          if (nz < 0 || nz >= GRID_RES) continue;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = x + ox;
            if (nx < 0 || nx >= GRID_RES) continue;
            sum += rawVis[nz * GRID_RES + nx];
            count++;
          }
        }
        const idx = z * GRID_RES + x;
        const vis = sum / count;
        const localH = this.heightGrid[idx];
        const p = idx * 4;
        this.rgba[p] = Math.round(vis * 255);
        this.rgba[p + 1] = Math.round(THREE.MathUtils.clamp(localH / 160, 0, 1) * 255);
        this.rgba[p + 2] = this.rgba[p];
        this.rgba[p + 3] = 255;
      }
    }

    this.texture.needsUpdate = true;
  }
}
