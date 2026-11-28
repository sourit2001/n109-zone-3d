import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PinScreenPosition, ShowcaseStop } from '../types';

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export class ShowcaseCamera {
  public controls: OrbitControls;
  private isFlying = false;
  private flyStartMs = 0;
  private flyDuration = 1.35;
  private startCamPos = new THREE.Vector3();
  private endCamPos = new THREE.Vector3();
  private startTarget = new THREE.Vector3();
  private endTarget = new THREE.Vector3();
  private arcLift = 0;

  private raycaster = new THREE.Raycaster();
  private pointerNDC = new THREE.Vector2();
  private projVec = new THREE.Vector3();

  constructor(
    public camera: THREE.PerspectiveCamera,
    private domElement: HTMLElement,
    private pickableRoot: THREE.Object3D
  ) {
    this.controls = new OrbitControls(this.camera, this.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.95;
    this.controls.panSpeed = 0.85;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 460;
    this.controls.maxPolarAngle = Math.PI * 0.482; // 防止穿入海面或地底
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.28;

    // 用户主动拖拽或滚轮时立即接管控制权，打断自动飞行
    this.controls.addEventListener('start', () => {
      this.isFlying = false;
    });

    // 双击任意建筑、大桥或高架桥面即可丝滑聚焦环绕该点
    this.domElement.addEventListener('dblclick', (ev) => this.handleDoubleClickFocus(ev));
  }

  public setAutoRotate(enabled: boolean): void {
    this.controls.autoRotate = enabled;
  }

  public setDistanceBounds(minD: number, maxD: number): void {
    this.controls.minDistance = minD;
    this.controls.maxDistance = maxD;
  }

  public flyTo(target: THREE.Vector3, camPos: THREE.Vector3, duration = 1.45): void {
    this.startCamPos.copy(this.camera.position);
    this.endCamPos.copy(camPos);
    this.startTarget.copy(this.controls.target);
    this.endTarget.copy(target);

    const travelDist = this.startCamPos.distanceTo(this.endCamPos);
    this.arcLift = Math.min(48, travelDist * 0.16);
    this.flyDuration = Math.max(0.85, duration);
    this.flyStartMs = performance.now();
    this.isFlying = true;
  }

  private handleDoubleClickFocus(ev: MouseEvent): void {
    const rect = this.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObject(this.pickableRoot, true);
    if (hits.length > 0) {
      const hitPt = hits[0].point;
      const offset = this.camera.position.clone().sub(this.controls.target);
      const nextDist = Math.max(28, Math.min(95, offset.length() * 0.62));
      offset.normalize().multiplyScalar(nextDist);
      const nextCam = hitPt.clone().add(offset);
      nextCam.y = Math.max(hitPt.y + 12, nextCam.y);
      this.flyTo(hitPt, nextCam, 1.05);
    }
  }

  public projectStopsToScreen(stops: ShowcaseStop[], width: number, height: number): PinScreenPosition[] {
    const results: PinScreenPosition[] = [];
    for (const stop of stops) {
      if (stop.category === 'overview') continue;

      this.projVec.set(stop.target[0], stop.target[1] + 16, stop.target[2]);
      const dist = this.camera.position.distanceTo(this.projVec);
      this.projVec.project(this.camera);

      const inFront = this.projVec.z > -1 && this.projVec.z < 1;
      const sx = (this.projVec.x * 0.5 + 0.5) * width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * height;
      const onScreen = inFront && sx > 30 && sx < width - 30 && sy > 40 && sy < height - 60;

      results.push({
        id: stop.id,
        x: sx,
        y: sy,
        visible: onScreen,
        distance: dist
      });
    }
    return results;
  }

  public update(_dt: number, _wallDt = _dt): void {
    if (this.isFlying) {
      const elapsedSec = (performance.now() - this.flyStartMs) * 0.001;
      const rawT = Math.min(1, elapsedSec / this.flyDuration);
      const k = easeInOutCubic(rawT);

      this.controls.target.lerpVectors(this.startTarget, this.endTarget, k);
      this.camera.position.lerpVectors(this.startCamPos, this.endCamPos, k);
      // 抛物线航拍抬升弧线，飞越摩天楼顶更自然
      this.camera.position.y += Math.sin(rawT * Math.PI) * this.arcLift;

      if (rawT >= 1) {
        this.isFlying = false;
      }
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = true;
      return;
    }

    this.controls.update();
  }
}
