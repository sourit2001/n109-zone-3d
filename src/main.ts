import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

import { SoundEngine } from './audio/SoundEngine';
import { ShowcaseCamera } from './camera/ShowcaseCamera';
import { SHOWCASE_STOPS } from './data/n109ShowcaseData';
import { createCinematicGradePass } from './graphics/CinematicGradePass';
import { ProceduralTextures } from './graphics/ProceduralTextures';
import { PhotoFacadeMaterials } from './graphics/PhotoFacadeMaterials';
import { SkyVisibilityMap } from './graphics/SkyVisibilityMap';
import { createEnvGroundLightsTexture, createEnvSkylineTexture } from './graphics/FacadeMaterial';
import { createN109SkyDomeMaterial } from './shaders/CurtainWallShader';
import { AtmosphereMood, DioramaCutawayId, ShowcaseStop } from './types';
import { ShowcaseUI } from './ui/ShowcaseUI';
import { InfrastructureBuilder } from './world/InfrastructureBuilder';
import { LandmarkDioramas } from './world/LandmarkDioramas';
import { SkyscraperGenerator } from './world/SkyscraperGenerator';

class N109DioramaShowcaseApp {
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private composer!: EffectComposer;
  private gtaoPass!: GTAOPass;
  private gradePass!: ShaderPass;

  private skyMesh!: THREE.Mesh;
  private skyMat!: THREE.ShaderMaterial;
  private moonLight!: THREE.DirectionalLight;
  private crimsonRimLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  // 血月高悬于北偏西风暴云层上方，航拍全景与东南高速关卡双视角均可直视血月与摩天群同框！
  private moonDir = new THREE.Vector3(-0.76, 0.23, -0.608).normalize();
  private targetMoodMix = 0;

  private textures!: ProceduralTextures;
  private skyVisMap!: SkyVisibilityMap;
  private photoMats!: PhotoFacadeMaterials;
  private skyscrapers!: SkyscraperGenerator;
  private infrastructure!: InfrastructureBuilder;
  private landmarks!: LandmarkDioramas;
  private showcaseCam!: ShowcaseCamera;
  private ui!: ShowcaseUI;
  private sound = new SoundEngine();
  private audioPlaying = false;
  private pendingScreenshot = false;

  private worldContainer = new THREE.Group();
  private clock = new THREE.Clock();

  public init(): void {
    const mount = document.getElementById('game-container');
    const uiRoot = document.getElementById('ui-root');
    if (!mount || !uiRoot) {
      throw new Error('Missing mount containers');
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.20;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    // 深海蓝雾，使远景万家灯火与高楼群呈现清澈的空气透视层次
    this.scene.fog = new THREE.FogExp2('#0c1528', 0.00088);

    this.camera = new THREE.PerspectiveCamera(
      42,
      window.innerWidth / window.innerHeight,
      1.0,
      1900
    );

    // 1. 永夜都会多色带环境反射 IBL（赋予黑曜石 clearcoat 玻璃幕墙与积水柏油路真实的冷蓝/绯红高光！）
    this.buildNocturnalIBL();
    this.skyMat = createN109SkyDomeMaterial();
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1350, 48, 32), this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.scene.add(this.skyMesh);

    // 2. 夜景电影布光：保留夜色氛围，同时让近景建筑结构、街道与地标清晰可读
    this.hemiLight = new THREE.HemisphereLight('#7a95cc', '#2a2f42', 1.35);
    this.scene.add(this.hemiLight);

    this.moonLight = new THREE.DirectionalLight('#b8cdf5', 1.9);
    this.moonLight.position.set(-145, 220, 175);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(2048, 2048);
    this.moonLight.shadow.camera.near = 20;
    this.moonLight.shadow.camera.far = 760;
    const sd = 275;
    this.moonLight.shadow.camera.left = -sd;
    this.moonLight.shadow.camera.right = sd;
    this.moonLight.shadow.camera.top = sd;
    this.moonLight.shadow.camera.bottom = -sd;
    this.moonLight.shadow.bias = -0.0004;
    this.moonLight.shadow.normalBias = 0.05;
    this.scene.add(this.moonLight);

    this.crimsonRimLight = new THREE.DirectionalLight('#e11d48', 0.45);
    this.crimsonRimLight.position.set(-110, 95, -260);
    this.scene.add(this.crimsonRimLight);

    // 东/东南向城市冷蓝漫反射补光：照亮背对月光的建筑立面，彻底消除近景黑糊死角
    const cityFillLight = new THREE.DirectionalLight('#7a9de0', 0.92);
    cityFillLight.position.set(195, 130, 165);
    this.scene.add(cityFillLight);

    // 3. 构建 1:1 地图对齐的水系、运河、高地、路网、摩天楼群与 17 处 Wiki 具名地标
    this.scene.add(this.worldContainer);
    this.textures = new ProceduralTextures();
    this.skyVisMap = new SkyVisibilityMap();
    this.photoMats = new PhotoFacadeMaterials(this.skyVisMap);

    this.infrastructure = new InfrastructureBuilder(
      this.worldContainer,
      this.textures,
      this.skyVisMap
    );
    this.infrastructure.buildAll();

    this.skyscrapers = new SkyscraperGenerator(
      this.worldContainer,
      this.textures,
      this.photoMats,
      this.skyVisMap
    );
    this.skyscrapers.populateMetropolisSkyline();

    this.landmarks = new LandmarkDioramas(
      this.scene,
      this.textures,
      this.photoMats,
      this.skyVisMap
    );
    this.worldContainer.add(this.landmarks.landmarksGroup);
    this.landmarks.buildAll();
    this.skyVisMap.bake();

    // 4. 初始化航拍自由旋转相机
    this.showcaseCam = new ShowcaseCamera(
      this.camera,
      this.renderer.domElement,
      this.worldContainer
    );
    const initialStop = SHOWCASE_STOPS[0];
    this.camera.position.set(...initialStop.cameraPos);
    this.showcaseCam.controls.target.set(...initialStop.target);
    this.showcaseCam.controls.update();

    // 5. 后处理管线：RenderPass -> GTAOPass 真实结构接触阴影 -> 丝滑霓虹辉光 -> ACES OutputPass
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    try {
      this.gtaoPass = new GTAOPass(this.scene, this.camera, w, h);
      this.gtaoPass.output = GTAOPass.OUTPUT.Default;
      this.gtaoPass.blendIntensity = 0.5;
      this.gtaoPass.updateGtaoMaterial({
        radius: 3.0,
        distanceExponent: 1.55,
        thickness: 2.4,
        distanceFallOff: 0.9,
        scale: 1.0,
        samples: 12
      });
      this.composer.addPass(this.gtaoPass);
    } catch (err) {
      console.warn('GTAOPass fallback:', err);
    }

    const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.36, 0.90);
    this.composer.addPass(bloom);
    this.composer.addPass(new OutputPass());
    this.gradePass = createCinematicGradePass();
    this.composer.addPass(this.gradePass);

    // 6. 构建同步制图导览 UI
    this.ui = new ShowcaseUI(uiRoot, {
      onSelectStop: (stop: ShowcaseStop) => {
        this.worldContainer.visible = true;
        this.skyMesh.visible = true;
        this.showcaseCam.setDistanceBounds(7, 520);
        // 仅在全区航拍俯瞰模式保持缓慢自动环绕；进入具体地标或血月远景机位时稳住镜头构图！
        this.showcaseCam.setAutoRotate(stop.id === 'aerial-overview');
        this.showcaseCam.flyTo(
          new THREE.Vector3(...stop.target),
          new THREE.Vector3(...stop.cameraPos),
          1.25
        );
      },
      onToggleMood: (mood: AtmosphereMood) => {
        this.targetMoodMix = mood === 'cold-harbor' ? 1.0 : 0.0;
        this.crimsonRimLight.color.set(mood === 'cold-harbor' ? '#38bdf8' : '#e11d48');
      },
      onToggleAutoRotate: (enabled: boolean) => {
        this.showcaseCam.setAutoRotate(enabled);
      },
      onToggleCutaway: (cutawayId: DioramaCutawayId | null) => {
        const res = this.landmarks.setActiveCutaway(cutawayId);
        if (res) {
          this.worldContainer.visible = false;
          this.showcaseCam.setDistanceBounds(4.5, 28);
          this.showcaseCam.flyTo(res.target, res.camPos, 0.95);
        } else {
          this.worldContainer.visible = true;
          this.showcaseCam.setDistanceBounds(7, 480);
        }
      },
      onToggleAudio: () => {
        this.sound.init();
        if (!this.audioPlaying) {
          this.audioPlaying = true;
          return true;
        }
        const muted = this.sound.toggleMute();
        return !muted;
      },
      onCapturePhoto: () => {
        this.pendingScreenshot = true;
      }
    });

    window.addEventListener('resize', () => this.onResize());
    this.animate();
  }

  /**
   * 真实夜景 IBL：用同一套血月风暴天空 + 地平线城市光污染 + 远景天际线窗灯 + 脚下路网灯点
   * 渲染成环境贴图，让玻璃幕墙反射出“真实存在的城市夜空”，而不是几块色卡。
   */
  private buildNocturnalIBL(): void {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();

      const envSky = createN109SkyDomeMaterial();
      envSky.uniforms['uMoonDir'].value.copy(this.moonDir);
      envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), envSky));

      const horizon = new THREE.Mesh(
        new THREE.CylinderGeometry(42, 42, 16, 96, 1, true),
        new THREE.MeshBasicMaterial({
          map: createEnvSkylineTexture(),
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide
        })
      );
      horizon.position.y = 2;
      envScene.add(horizon);

      const ground = new THREE.Mesh(
        new THREE.CircleGeometry(48, 48),
        new THREE.MeshBasicMaterial({ map: createEnvGroundLightsTexture() })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -6;
      envScene.add(ground);

      this.scene.environment = pmrem.fromScene(envScene, 0.02).texture;
      this.scene.environmentIntensity = 2.6;
      pmrem.dispose();
    } catch (err) {
      console.warn('IBL generation fallback:', err);
    }
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);

    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    const elapsed = this.clock.elapsedTime;

    const curMix = this.skyMat.uniforms['uMoodMix'].value as number;
    this.skyMat.uniforms['uMoodMix'].value = THREE.MathUtils.lerp(
      curMix,
      this.targetMoodMix,
      3.5 * dt
    );
    this.skyMat.uniforms['uTime'].value = elapsed;
    this.skyMat.uniforms['uMoonDir'].value.copy(this.moonDir);
    this.skyMesh.position.copy(this.camera.position);

    this.showcaseCam.update(dt, rawDt);
    if (this.gradePass) {
      this.gradePass.uniforms['uTime'].value = elapsed;
    }
    if (this.worldContainer.visible) {
      this.infrastructure.update(dt, elapsed, this.camera.position);
      this.skyscrapers.update(elapsed, this.moonDir);
      this.landmarks.update(dt, elapsed);
    } else {
      this.landmarks.update(dt, elapsed);
    }

    const pins = this.showcaseCam.projectStopsToScreen(
      SHOWCASE_STOPS,
      window.innerWidth,
      window.innerHeight
    );
    this.ui.updateFrame(pins, this.showcaseCam.controls.target, this.camera.position);

    this.composer.render();

    if (this.pendingScreenshot) {
      this.pendingScreenshot = false;
      try {
        const dataUrl = this.renderer.domElement.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = `n109-blue-hour-${Date.now()}.png`;
        link.click();
      } catch (err) {
        console.warn('Cinema photo capture failed:', err);
      }
    }
  };
}

try {
  const app = new N109DioramaShowcaseApp();
  app.init();
} catch (err) {
  console.error('N109 Showcase initialization error:', err);
}
