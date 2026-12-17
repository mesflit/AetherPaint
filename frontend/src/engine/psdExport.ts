import { LayerMeta } from '../types/studio';

export interface PsdLayerInput {
  meta: LayerMeta;
  canvas: HTMLCanvasElement;
}

const BLEND_TO_PSD: Record<string, string> = {
  'source-over': 'norm',
  multiply: 'mul ',
  screen: 'scrn',
  overlay: 'over',
  darken: 'dark',
  lighten: 'lite',
  'color-dodge': 'div ',
  'color-burn': 'idiv',
  'hard-light': 'hLit',
  'soft-light': 'sLit',
  difference: 'diff',
  exclusion: 'smud',
  hue: 'hue ',
  saturation: 'sat ',
  color: 'colr',
  luminosity: 'lum ',
  lighter: 'lddg',
};

class BinaryWriter {
  private chunks: Uint8Array[] = [];
  private total = 0;

  writeBytes(bytes: Uint8Array): void {
    this.chunks.push(bytes);
    this.total += bytes.length;
  }

  writeString(str: string): void {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
    this.writeBytes(out);
  }

  writeUint8(v: number): void {
    this.writeBytes(new Uint8Array([v & 0xff]));
  }

  writeUint16(v: number): void {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setUint16(0, v, false);
    this.writeBytes(b);
  }

  writeInt16(v: number): void {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setInt16(0, v, false);
    this.writeBytes(b);
  }

  writeUint32(v: number): void {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, v >>> 0, false);
    this.writeBytes(b);
  }

  writeInt32(v: number): void {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setInt32(0, v, false);
    this.writeBytes(b);
  }

  get length(): number {
    return this.total;
  }

  toUint8Array(): Uint8Array {
    const result = new Uint8Array(this.total);
    let offset = 0;
    for (const c of this.chunks) {
      result.set(c, offset);
      offset += c.length;
    }
    return result;
  }
}

/**
 * Generates a standards-compliant multi-layer Adobe Photoshop .PSD binary Blob.
 * Opens natively in Photoshop, Clip Studio Paint, Krita, GIMP, and Photopea.
 */
export function exportToPsd(
  width: number,
  height: number,
  layers: PsdLayerInput[],
  compositeCanvas: HTMLCanvasElement
): Blob {
  const w = new BinaryWriter();

  // 1. File Header Section (26 bytes)
  w.writeString('8BPS');
  w.writeUint16(1); // Version 1
  w.writeBytes(new Uint8Array(6)); // Reserved
  w.writeUint16(4); // Channels: RGBA
  w.writeUint32(height);
  w.writeUint32(width);
  w.writeUint16(8); // 8 bits per channel
  w.writeUint16(3); // Color mode: RGB

  // 2. Color Mode Data Section (empty for RGB)
  w.writeUint32(0);

  // 3. Image Resources Section (empty)
  w.writeUint32(0);

  // 4. Layer and Mask Information Section
  const layerInfo = new BinaryWriter();
  layerInfo.writeInt16(layers.length);

  const channelPayloads: Uint8Array[][] = [];
  const pixelCount = width * height;

  // PSD stores layers bottom-to-top
  for (const layer of layers) {
    const ctx = layer.canvas.getContext('2d', { willReadFrequently: true })!;
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const chA = new Uint8Array(pixelCount);
    const chR = new Uint8Array(pixelCount);
    const chG = new Uint8Array(pixelCount);
    const chB = new Uint8Array(pixelCount);
    for (let i = 0, p = 0; i < rgba.length; i += 4, p++) {
      chR[p] = rgba[i];
      chG[p] = rgba[i + 1];
      chB[p] = rgba[i + 2];
      chA[p] = rgba[i + 3];
    }
    channelPayloads.push([chA, chR, chG, chB]);

    // Layer record
    layerInfo.writeInt32(0); // top
    layerInfo.writeInt32(0); // left
    layerInfo.writeInt32(height); // bottom
    layerInfo.writeInt32(width); // right
    layerInfo.writeUint16(4); // 4 channels: -1(A), 0(R), 1(G), 2(B)
    const chLen = 2 + pixelCount; // 2 bytes compression + raw data
    layerInfo.writeInt16(-1);
    layerInfo.writeUint32(chLen);
    layerInfo.writeInt16(0);
    layerInfo.writeUint32(chLen);
    layerInfo.writeInt16(1);
    layerInfo.writeUint32(chLen);
    layerInfo.writeInt16(2);
    layerInfo.writeUint32(chLen);

    layerInfo.writeString('8BIM');
    layerInfo.writeString(BLEND_TO_PSD[layer.meta.blendMode] ?? 'norm');
    layerInfo.writeUint8(Math.round(layer.meta.opacity * 255));
    layerInfo.writeUint8(layer.meta.clippingMask ? 1 : 0);
    const flags = (layer.meta.visible ? 0 : 2) | (layer.meta.alphaLock ? 1 : 0);
    layerInfo.writeUint8(flags);
    layerInfo.writeUint8(0); // filler

    // Extra data: mask(0) + blending ranges(0) + Pascal layer name (padded to 4 bytes)
    const cleanName = layer.meta.name.replace(/[^\x20-\x7e]/g, '_').slice(0, 250) || 'Layer';
    const nameLen = cleanName.length;
    const paddedNameLen = Math.ceil((nameLen + 1) / 4) * 4;
    const extraLen = 4 + 4 + paddedNameLen;
    layerInfo.writeUint32(extraLen);
    layerInfo.writeUint32(0); // Layer mask data
    layerInfo.writeUint32(0); // Layer blending ranges
    layerInfo.writeUint8(nameLen);
    layerInfo.writeString(cleanName);
    for (let p = nameLen + 1; p < paddedNameLen; p++) layerInfo.writeUint8(0);
  }

  // Channel image data for each layer
  for (const channels of channelPayloads) {
    for (const ch of channels) {
      layerInfo.writeUint16(0); // Raw compression
      layerInfo.writeBytes(ch);
    }
  }

  const layerInfoBytes = layerInfo.toUint8Array();
  const paddedLayerInfoLen = layerInfoBytes.length + (layerInfoBytes.length % 2);
  const layerSectionLen = 4 + paddedLayerInfoLen + 4; // layerInfoLen + layerInfo + globalMask(0)

  w.writeUint32(layerSectionLen);
  w.writeUint32(paddedLayerInfoLen);
  w.writeBytes(layerInfoBytes);
  if (layerInfoBytes.length % 2 !== 0) w.writeUint8(0);
  w.writeUint32(0); // Global layer mask info

  // 5. Merged Composite Image Data Section
  const compCtx = compositeCanvas.getContext('2d', { willReadFrequently: true })!;
  const compRgba = compCtx.getImageData(0, 0, width, height).data;
  w.writeUint16(0); // Raw compression
  const compR = new Uint8Array(pixelCount);
  const compG = new Uint8Array(pixelCount);
  const compB = new Uint8Array(pixelCount);
  const compA = new Uint8Array(pixelCount);
  for (let i = 0, p = 0; i < compRgba.length; i += 4, p++) {
    compR[p] = compRgba[i];
    compG[p] = compRgba[i + 1];
    compB[p] = compRgba[i + 2];
    compA[p] = compRgba[i + 3];
  }
  w.writeBytes(compR);
  w.writeBytes(compG);
  w.writeBytes(compB);
  w.writeBytes(compA);

  const bytes = w.toUint8Array();
  const ab = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(ab).set(bytes);
  return new Blob([ab], { type: 'application/octet-stream' });
}
