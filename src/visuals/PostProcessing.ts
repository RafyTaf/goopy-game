import * as THREE from 'three';
import {
  BlendFunction,
  BloomEffect,
  DepthOfFieldEffect,
  Effect,
  EffectComposer,
  EffectPass,
  NormalPass,
  RenderPass,
  SSAOEffect,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';
import type { QualityTier } from './QualityManager';

const GOOPY_GRADE_FRAGMENT = /* glsl */ `
uniform float uImpactPunch;
uniform float uLetterbox;
uniform float uVignetteStrength;
uniform float uSaturation;
uniform float uContrast;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 centered = uv - 0.5;
  float dist = length(centered);

  // 1. Brief crisp chromatic aberration + subtle radial punch on big impacts / perfect parries
  vec3 col = inputColor.rgb;
  if (uImpactPunch > 0.002) {
    vec2 dir = centered * (uImpactPunch * 0.011 * (0.45 + dist * 1.4));
    float r = texture2D(inputBuffer, clamp(uv + dir, 0.0, 1.0)).r;
    float g = col.g;
    float b = texture2D(inputBuffer, clamp(uv - dir, 0.0, 1.0)).b;
    // Slight radial edge accent
    vec3 edgeTap = texture2D(inputBuffer, clamp(uv - centered * uImpactPunch * 0.016, 0.0, 1.0)).rgb;
    col = mix(vec3(r, g, b), edgeTap, uImpactPunch * 0.22 * smoothstep(0.25, 0.72, dist));
  }

  // 2. Rainbow Reactor stylized color grading (deep purple-violet shadows, vivid neon highlights)
  vec3 lift = vec3(0.007, -0.012, 0.022);
  vec3 gain = vec3(1.04, 1.02, 1.05);
  col = max(col + lift * (1.0 - col), 0.0) * gain;

  // Gentle crisp S-curve contrast without crushing black cartoon outlines
  vec3 mid = vec3(0.5);
  col = clamp(mix(mid, col, uContrast), 0.0, 4.0);

  // Clean vibrance-aware saturation boost (keeps Goopy red & cyan trims crisp)
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float maxC = max(col.r, max(col.g, col.b));
  float minC = min(col.r, min(col.g, col.b));
  float sat = maxC - minC;
  float satBoost = mix(uSaturation, 1.0 + (uSaturation - 1.0) * 0.45, clamp(sat, 0.0, 1.0));
  col = max(mix(vec3(luma), col, satBoost), 0.0);

  // 3. Subtle smooth vignette (deepens slightly during cinematic finishers)
  float vig = smoothstep(0.42, 1.02, dist * 1.32);
  col *= 1.0 - vig * uVignetteStrength;

  // 4. Smooth cinematic letterbox bars during finishers only
  if (uLetterbox > 0.002) {
    float barH = 0.075 * uLetterbox;
    float edgeSoft = 0.004;
    float topMask = smoothstep(barH, barH + edgeSoft, uv.y);
    float botMask = smoothstep(barH, barH + edgeSoft, 1.0 - uv.y);
    col *= topMask * botMask;
  }

  outputColor = vec4(col, inputColor.a);
}
`;

class GoopyGradeEffect extends Effect {
  public readonly uImpactPunch: THREE.Uniform<number>;
  public readonly uLetterbox: THREE.Uniform<number>;
  public readonly uVignetteStrength: THREE.Uniform<number>;
  public readonly uSaturation: THREE.Uniform<number>;
  public readonly uContrast: THREE.Uniform<number>;

  constructor() {
    const uImpactPunch = new THREE.Uniform(0.0);
    const uLetterbox = new THREE.Uniform(0.0);
    const uVignetteStrength = new THREE.Uniform(0.16);
    const uSaturation = new THREE.Uniform(1.16);
    const uContrast = new THREE.Uniform(1.08);

    super('GoopyGradeEffect', GOOPY_GRADE_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform<number>>([
        ['uImpactPunch', uImpactPunch],
        ['uLetterbox', uLetterbox],
        ['uVignetteStrength', uVignetteStrength],
        ['uSaturation', uSaturation],
        ['uContrast', uContrast],
      ]),
    });

    this.uImpactPunch = uImpactPunch;
    this.uLetterbox = uLetterbox;
    this.uVignetteStrength = uVignetteStrength;
    this.uSaturation = uSaturation;
    this.uContrast = uContrast;
  }
}

export class PostProcessingPipeline {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer!: EffectComposer;

  private bloomEffect!: BloomEffect;
  private ssaoEffect: SSAOEffect | null = null;
  private mainPass!: EffectPass;
  private dofEffect: DepthOfFieldEffect | null = null;
  private dofPass: EffectPass | null = null;
  private gradeEffect!: GoopyGradeEffect;

  private currentTier: QualityTier = 'high';
  private impactPunch = 0;
  private letterboxCurrent = 0;
  private letterboxTarget = 0;
  private dofBlend = 0;
  private dofTarget = 0;
  private dofFocusWorldDist = 7.5;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    initialTier: QualityTier,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.currentTier = initialTier;

    // Tone mapping is handled cleanly once at the end of the HDR post chain
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.buildComposer(initialTier);
  }

  private buildComposer(tier: QualityTier): void {
    if (this.composer) {
      this.composer.dispose();
    }
    this.ssaoEffect = null;
    this.dofEffect = null;
    this.dofPass = null;

    const multisampling = tier === 'high' ? 4 : 0;
    this.composer = new EffectComposer(this.renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling,
    });

    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    // Selective HDR mipmap bloom (glowing magenta/cyan/amber neon trims, rainbow core, crystals & hit sparks)
    this.bloomEffect = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: 0.88,
      luminanceSmoothing: 0.25,
      intensity: tier === 'high' ? 0.78 : tier === 'medium' ? 0.62 : 0.45,
      radius: tier === 'high' ? 0.66 : 0.56,
      resolutionScale: tier === 'high' ? 0.5 : tier === 'medium' ? 0.35 : 0.25,
    });

    this.gradeEffect = new GoopyGradeEffect();
    const toneMapping = new ToneMappingEffect({
      mode: ToneMappingMode.ACES_FILMIC,
    });

    // High tier: add purple-tinted half-res SSAO for crisp contact shadows where walls/crates meet floors
    if (tier === 'high') {
      const normalPass = new NormalPass(this.scene, this.camera);
      this.composer.addPass(normalPass);

      this.ssaoEffect = new SSAOEffect(this.camera, normalPass.texture, {
        blendFunction: BlendFunction.MULTIPLY,
        samples: 8,
        rings: 2,
        distanceThreshold: 0.55,
        distanceFalloff: 0.25,
        rangeThreshold: 0.015,
        rangeFalloff: 0.008,
        luminanceInfluence: 0.7,
        radius: 0.048,
        intensity: 1.45,
        bias: 0.025,
        fade: 0.01,
        color: new THREE.Color(0x160932),
        resolutionScale: 0.45,
      });

      this.mainPass = new EffectPass(
        this.camera,
        this.ssaoEffect,
        this.bloomEffect,
        this.gradeEffect,
        toneMapping,
      );
      this.composer.addPass(this.mainPass);
    } else {
      this.mainPass = new EffectPass(
        this.camera,
        this.bloomEffect,
        this.gradeEffect,
        toneMapping,
      );
      this.composer.addPass(this.mainPass);
    }

    // Depth-of-Field pass: ONLY enabled during cinematic finishers (0ms during normal gameplay!)
    if (tier !== 'low') {
      this.dofEffect = new DepthOfFieldEffect(this.camera, {
        worldFocusDistance: 7.5,
        worldFocusRange: 4.8,
        bokehScale: 0.0,
        resolutionScale: tier === 'high' ? 0.5 : 0.35,
      });
      this.dofPass = new EffectPass(this.camera, this.dofEffect);
      this.dofPass.enabled = false;
      this.composer.addPass(this.dofPass);
      // CRITICAL: because dofPass starts disabled, mainPass MUST render to screen!
      this.dofPass.renderToScreen = false;
      this.mainPass.renderToScreen = true;
    }
  }

  public applyQuality(tier: QualityTier, width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(pixelRatio);
    const tierChanged = tier !== this.currentTier;
    if (tierChanged) {
      this.currentTier = tier;
      this.buildComposer(tier);
    }
    this.composer.setSize(width, height, false);
    if (tierChanged) {
      this.prewarm();
    }
  }

  public setSize(width: number, height: number): void {
    this.composer.setSize(width, height, false);
  }

  public triggerImpactPunch(strength: number): void {
    this.impactPunch = Math.min(1.0, Math.max(this.impactPunch, strength));
  }

  public setCinematicState(active: boolean, focusDistMeters = 7.5): void {
    this.letterboxTarget = active ? 1.0 : 0.0;
    this.dofTarget = active ? 1.0 : 0.0;
    if (active && Number.isFinite(focusDistMeters) && focusDistMeters > 1.0) {
      this.dofFocusWorldDist = focusDistMeters;
    }
  }

  public render(rawDt: number): void {
    const dt = Math.min(Math.max(rawDt, 0.0001), 0.05);

    // Decay impact chromatic-aberration / radial punch quickly so it feels crisp, never smeary
    if (this.impactPunch > 0.001) {
      this.impactPunch *= Math.exp(-16.0 * dt);
      if (this.impactPunch < 0.002) this.impactPunch = 0;
    }

    // Smooth cinematic letterbox and vignette transition
    const cinBlend = 1 - Math.exp(-12.0 * dt);
    this.letterboxCurrent += (this.letterboxTarget - this.letterboxCurrent) * cinBlend;
    if (Math.abs(this.letterboxCurrent - this.letterboxTarget) < 0.002) {
      this.letterboxCurrent = this.letterboxTarget;
    }

    this.dofBlend += (this.dofTarget - this.dofBlend) * cinBlend;
    if (Math.abs(this.dofBlend - this.dofTarget) < 0.002) {
      this.dofBlend = this.dofTarget;
    }

    this.gradeEffect.uImpactPunch.value = this.impactPunch;
    this.gradeEffect.uLetterbox.value = this.letterboxCurrent;
    this.gradeEffect.uVignetteStrength.value = 0.16 + this.letterboxCurrent * 0.14;

    if (this.dofEffect && this.dofPass) {
      const enableDof = this.dofBlend > 0.02;
      if (this.dofPass.enabled !== enableDof) {
        this.dofPass.enabled = enableDof;
        this.dofPass.renderToScreen = enableDof;
        this.mainPass.renderToScreen = !enableDof;
      }
      if (enableDof) {
        const coc = this.dofEffect.circleOfConfusionMaterial;
        coc.worldFocusDistance = this.dofFocusWorldDist;
        coc.worldFocusRange = 4.6;
        this.dofEffect.bokehScale = (this.currentTier === 'high' ? 2.8 : 2.1) * this.dofBlend;
      }
    }

    this.composer.render(dt);
  }

  /**
   * Compiles all post-processing passes (including finisher DOF if present) once at load
   * so the first punch, finisher, or room transition never causes a shader-compile freeze!
   */
  public prewarm(): void {
    try {
      this.composer.render(0.016);
      if (this.dofEffect && this.dofPass) {
        this.dofPass.enabled = true;
        this.dofPass.renderToScreen = true;
        this.mainPass.renderToScreen = false;
        this.dofEffect.bokehScale = 2.0;
        this.composer.render(0.016);
        this.dofEffect.bokehScale = 0.0;
        this.dofPass.enabled = false;
        this.dofPass.renderToScreen = false;
        this.mainPass.renderToScreen = true;
      }
    } catch {
      // Ignore prewarm failures on constrained contexts
    }
  }

  public dispose(): void {
    this.composer.dispose();
  }
}
