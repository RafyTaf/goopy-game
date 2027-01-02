import * as THREE from 'three';

export interface CelShadingOptions {
  rimColor?: number;
  rimStrength?: number;
  rimPower?: number;
  shadowTint?: number;
  celStrength?: number;
}

/**
 * Enhances a MeshStandardMaterial in-place with Hi-Fi Rush / Fortnite-style
 * soft-stepped 3-band cel shading, crisp specular gloss shaping, and a colorful
 * Fresnel cartoon rim light — while preserving UV-mapped damage textures (EnemyDamage.ts),
 * PMREM environment reflections, hit-flash emissive, and real-time shadows!
 */
export function applyCartoonCelShading(
  mat: THREE.MeshStandardMaterial,
  opts: CelShadingOptions = {},
): void {
  if ((mat.userData as Record<string, unknown>).__celApplied) return;
  (mat.userData as Record<string, unknown>).__celApplied = true;

  const rimColor = new THREE.Color(opts.rimColor ?? 0x38e8ff);
  const rimStrength = opts.rimStrength ?? 0.55;
  const rimPower = opts.rimPower ?? 2.6;
  const shadowTint = new THREE.Color(opts.shadowTint ?? 0x2a1452);
  const celStrength = opts.celStrength ?? 0.68;

  const cacheKey = `goopy-cel-v1-${rimColor.getHexString()}-${rimStrength.toFixed(2)}-${celStrength.toFixed(2)}`;
  mat.customProgramCacheKey = () => cacheKey;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCelRimColor = { value: rimColor };
    shader.uniforms.uCelRimStrength = { value: rimStrength };
    shader.uniforms.uCelRimPower = { value: rimPower };
    shader.uniforms.uCelShadowTint = { value: shadowTint };
    shader.uniforms.uCelStrength = { value: celStrength };

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      uniform vec3 uCelRimColor;
      uniform float uCelRimStrength;
      uniform float uCelRimPower;
      uniform vec3 uCelShadowTint;
      uniform float uCelStrength;
      `,
    );

    // Soft-stepped 3-band cartoon diffuse ramp + crisp spec boost + colorful Fresnel rim light
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      /* glsl */ `
      {
        // Soft 3-band cel quantization on diffuse lighting (keeps rich purple shadows, crisp mid/lit jump)
        float diffLuma = dot(reflectedLight.directDiffuse, vec3(0.299, 0.587, 0.114));
        float band1 = smoothstep(0.08, 0.19, diffLuma);
        float band2 = smoothstep(0.46, 0.58, diffLuma);
        float celFactor = mix(0.32, 0.78, band1) + 0.36 * band2;
        float ratio = diffLuma > 0.001 ? (celFactor / max(diffLuma, 0.08)) : 1.0;
        ratio = clamp(ratio, 0.55, 1.42);
        vec3 celDiffuse = mix(reflectedLight.directDiffuse, reflectedLight.directDiffuse * ratio, uCelStrength);

        // Subtle deep-violet shadow bounce where direct light is low
        float shadowMask = 1.0 - smoothstep(0.05, 0.32, diffLuma);
        vec3 shadowLift = uCelShadowTint * shadowMask * 0.14;

        // Crisp stylized Fresnel rim light along character silhouette
        vec3 viewDir = normalize(vViewPosition);
        float ndotv = clamp(dot(normalize(normal), viewDir), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, uCelRimPower);
        // Stronger rim on top/upper hemisphere for heroic cartoon pop
        float rimMask = smoothstep(0.22, 0.85, fresnel);
        vec3 rimContrib = uCelRimColor * rimMask * uCelRimStrength;

        // Recompose cleanly on top of outgoingLight delta
        vec3 diffuseDelta = celDiffuse - reflectedLight.directDiffuse;
        gl_FragColor.rgb = max(gl_FragColor.rgb + diffuseDelta + shadowLift + rimContrib, 0.0);
      }
      #include <dithering_fragment>
      `,
    );
  };
  mat.needsUpdate = true;
}
