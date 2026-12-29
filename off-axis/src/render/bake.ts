import { LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RedFormat, RepeatWrapping, RGFormat, ShaderMaterial, UnsignedByteType, WebGLRenderTarget, type BufferGeometry, type IUniform, type WebGLRenderer } from 'three';

/** Calcule une fois, sur la carte graphique, un motif qui ne changera plus : le lire ensuite coûte une seule lecture de texture. */
export function bake(renderer: WebGLRenderer, w: number, h: number, vertex: string, fragment: string, uniforms: Record<string, IUniform> = {}, o: { channels?: 1 | 2; mips?: boolean; shape?: BufferGeometry } = {}) {
  const rt = new WebGLRenderTarget(w, h, { format: o.channels === 2 ? RGFormat : RedFormat, type: UnsignedByteType, depthBuffer: false, generateMipmaps: !!o.mips, minFilter: o.mips ? LinearMipmapLinearFilter : LinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping });
  const quad = new Mesh(o.shape ?? new PlaneGeometry(2, 2), new ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms, depthTest: false, depthWrite: false, side: 2 }));
  quad.frustumCulled = false;
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(quad, new OrthographicCamera());
  renderer.setRenderTarget(was);
  quad.material.dispose();
  if (!o.shape) quad.geometry.dispose();
  return rt;
}
