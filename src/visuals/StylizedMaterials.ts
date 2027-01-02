import * as THREE from 'three';

export interface CelShadingOptions {
  rimColor?: number;
  rimStrength?: number;
  rimDarken?: number;
  rimPower?: number;
  shadowTint?: number;
  celStrength?: number;
}

/**
 * Enhances a MeshStandardMaterial in-place with Hi-Fi Rush / Fortnite-style
 * soft-stepped 3-band cel shading and a subtle neutral dark ink edge that blends
 * cleanly into the thick black cartoon outlines — with NO colored/cyan halo!
 */
export function applyCartoonCelShading(
  mat: THREE.MeshStandardMaterial,
  opts: CelShadingOptions = {},
): void {
  if ((mat.userData as Record<string, unknown>).__celApplied) return;
  (mat.userData as Record<string, unknown>).__celApplied = true;

  const rimColor = new THREE.Color(opts.rimColor ?? 0x090714);
  const rimStrength = opts.rimStrength ?? 0.0;
  const rimDarken = opts.rimDarken ?? 0.16;
  const rimPower = opts.rimPower ?? 3.0;
  const shadowTint = new THREE.Color(opts.shadowTint ?? 0x24143e);
  const celStrength = opts.celStrength ?? 0.66;

  // Use a single shared shader program across all cel-shaded characters to avoid per-enemy shader compiles!
  mat.customProgramCacheKey = () => 'goopy-cel-v2-shared';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCelRimColor = { value: rimColor };
    shader.uniforms.uCelRimStrength = { value: rimStrength };
    shader.uniforms.uCelRimDarken = { value: rimDarken };
    shader.uniforms.uCelRimPower = { value: rimPower };
    shader.uniforms.uCelShadowTint = { value: shadowTint };
    shader.uniforms.uCelStrength = { value: celStrength };

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      uniform vec3 uCelRimColor;
      uniform float uCelRimStrength;
      uniform float uCelRimDarken;
      uniform float uCelRimPower;
      uniform vec3 uCelShadowTint;
      uniform float uCelStrength;
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      /* glsl */ `
      {
        float diffLuma = dot(reflectedLight.directDiffuse, vec3(0.299, 0.587, 0.114));
        float band1 = smoothstep(0.08, 0.19, diffLuma);
        float band2 = smoothstep(0.46, 0.58, diffLuma);
        float celFactor = mix(0.32, 0.78, band1) + 0.36 * band2;
        float ratio = diffLuma > 0.001 ? (celFactor / max(diffLuma, 0.08)) : 1.0;
        ratio = clamp(ratio, 0.55, 1.42);
        vec3 celDiffuse = mix(reflectedLight.directDiffuse, reflectedLight.directDiffuse * ratio, uCelStrength);

        float shadowMask = 1.0 - smoothstep(0.05, 0.32, diffLuma);
        vec3 shadowLift = uCelShadowTint * shadowMask * 0.11;

        vec3 viewDir = normalize(vViewPosition);
        float ndotv = clamp(dot(normalize(normal), viewDir), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, uCelRimPower);
        float edgeMask = smoothstep(0.32, 0.92, fresnel);

        vec3 diffuseDelta = celDiffuse - reflectedLight.directDiffuse;
        vec3 col = max(gl_FragColor.rgb + diffuseDelta + shadowLift, 0.0);
        if (uCelRimDarken > 0.001) {
          col *= 1.0 - edgeMask * uCelRimDarken;
        }
        if (uCelRimStrength > 0.001) {
          col += uCelRimColor * edgeMask * uCelRimStrength;
        }
        gl_FragColor.rgb = max(col, 0.0);
      }
      #include <dithering_fragment>
      `,
    );
  };
  mat.needsUpdate = true;
}
