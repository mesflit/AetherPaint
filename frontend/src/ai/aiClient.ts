import {
  AIGenerationParams,
  AIModelEntry,
  AIProviderEndpoint,
} from '../types/studio';

export interface BridgeHealthResponse {
  status: string;
  mode: 'fastapi' | 'stdlib';
  version: string;
  capabilities: {
    diffusers: boolean;
    torch: boolean;
    gpu: string;
    realesrgan: boolean;
    rembg: boolean;
    comfyuiProxy: boolean;
    a1111Proxy: boolean;
  };
}

export interface AIGenerationResult {
  images: string[]; // base64 data URLs
  seed?: number;
  width?: number;
  height?: number;
  enhancedPrompt?: string;
  providerUsed: string;
  info?: string;
}

export const DEFAULT_PROVIDERS: AIProviderEndpoint[] = [
  {
    id: 'snapdragon-device',
    name: 'On-Device Snapdragon AI (Hexagon NPU / Adreno)',
    type: 'snapdragon-device',
    baseUrl: 'device://snapdragon',
    enabled: true,
    defaultModel: 'on-device-auto',
    status: 'online',
  },
  {
    id: 'local-bridge',
    name: 'Local / LAN Python AI Bridge',
    type: 'local-bridge',
    baseUrl: 'http://127.0.0.1:7865',
    enabled: true,
    defaultModel: 'auto',
    status: 'unknown',
  },
  {
    id: 'comfyui-local',
    name: 'ComfyUI (Local)',
    type: 'comfyui',
    baseUrl: 'http://127.0.0.1:8188',
    enabled: true,
    defaultModel: 'v1-5-pruned-emaonly.safetensors',
    status: 'unknown',
  },
  {
    id: 'a1111-local',
    name: 'Automatic1111 / Forge',
    type: 'a1111',
    baseUrl: 'http://127.0.0.1:7860',
    enabled: true,
    defaultModel: '',
    status: 'unknown',
  },
  {
    id: 'ollama-local',
    name: 'Ollama (Local LLM / Prompt)',
    type: 'ollama',
    baseUrl: 'http://127.0.0.1:11434',
    enabled: true,
    defaultModel: 'qwen2.5:latest',
    status: 'unknown',
  },
  {
    id: 'koboldcpp-local',
    name: 'KoboldCPP / LM Studio',
    type: 'koboldcpp',
    baseUrl: 'http://127.0.0.1:5001',
    enabled: false,
    defaultModel: 'local-gguf',
    status: 'unknown',
  },
  {
    id: 'openai-cloud',
    name: 'OpenAI (gpt-image-1 / DALL-E)',
    type: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    enabled: false,
    defaultModel: 'gpt-image-1',
    status: 'unknown',
  },
  {
    id: 'gemini-cloud',
    name: 'Google Gemini / Imagen',
    type: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: '',
    enabled: false,
    defaultModel: 'imagen-3.0-generate-002',
    status: 'unknown',
  },
  {
    id: 'fal-cloud',
    name: 'Fal.ai (Flux / SDXL / Upscale)',
    type: 'fal',
    baseUrl: 'https://fal.run',
    apiKey: '',
    enabled: false,
    defaultModel: 'fal-ai/flux/schnell',
    status: 'unknown',
  },
  {
    id: 'custom-endpoint',
    name: 'Custom OpenAI-Compatible API',
    type: 'custom',
    baseUrl: 'http://127.0.0.1:8000/v1',
    apiKey: '',
    enabled: false,
    defaultModel: 'custom-model',
    status: 'unknown',
  },
];

function stripDataPrefix(dataUrl?: string): string | undefined {
  if (!dataUrl) return undefined;
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

export class UniversalAIClient {
  private bridgeUrl = 'http://127.0.0.1:7865';

  public setBridgeUrl(url: string): void {
    this.bridgeUrl = url.replace(/\/$/, '');
  }

  public async checkBridgeHealth(): Promise<BridgeHealthResponse | null> {
    try {
      const res = await fetch(`${this.bridgeUrl}/api/health`, {
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) return null;
      return (await res.json()) as BridgeHealthResponse;
    } catch {
      return null;
    }
  }

  public async scanModels(
    providers: AIProviderEndpoint[],
    extraDirs: string[] = []
  ): Promise<{ models: AIModelEntry[]; providerStatuses: Record<string, 'online' | 'offline'> }> {
    const providerStatuses: Record<string, 'online' | 'offline'> = {};
    const models: AIModelEntry[] = [];

    // Try via Local Python Bridge first (handles CORS & local filesystem scanning!)
    try {
      const res = await fetch(`${this.bridgeUrl}/api/models/discover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providers, extra_dirs: extraDirs }),
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const data = await res.json();
        return {
          models: data.models ?? [],
          providerStatuses: data.provider_statuses ?? {},
        };
      }
    } catch {
      // Fallback to direct browser probes if bridge isn't running
    }

    // Direct browser fallback for local CORS-enabled APIs (A1111, ComfyUI, Ollama)
    for (const p of providers) {
      if (!p.enabled) continue;
      if (p.type === 'a1111') {
        try {
          const r = await fetch(`${p.baseUrl.replace(/\/$/, '')}/sdapi/v1/sd-models`, {
            signal: AbortSignal.timeout(2000),
          });
          if (r.ok) {
            providerStatuses[p.id] = 'online';
            const list = await r.json();
            for (const m of list) {
              models.push({
                id: `${p.id}:${m.title || m.model_name}`,
                name: m.model_name || m.title,
                providerId: p.id,
                providerType: 'a1111',
                kind: 'checkpoint',
              });
            }
          } else {
            providerStatuses[p.id] = 'offline';
          }
        } catch {
          providerStatuses[p.id] = 'offline';
        }
      } else if (p.type === 'comfyui') {
        try {
          const r = await fetch(`${p.baseUrl.replace(/\/$/, '')}/object_info/CheckpointLoaderSimple`, {
            signal: AbortSignal.timeout(2000),
          });
          if (r.ok) {
            providerStatuses[p.id] = 'online';
            const info = await r.json();
            const names: string[] = info?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] ?? [];
            for (const name of names) {
              models.push({
                id: `${p.id}:${name}`,
                name,
                providerId: p.id,
                providerType: 'comfyui',
                kind: 'checkpoint',
              });
            }
          } else {
            providerStatuses[p.id] = 'offline';
          }
        } catch {
          providerStatuses[p.id] = 'offline';
        }
      } else if (p.type === 'ollama') {
        try {
          const r = await fetch(`${p.baseUrl.replace(/\/$/, '')}/api/tags`, {
            signal: AbortSignal.timeout(2000),
          });
          if (r.ok) {
            providerStatuses[p.id] = 'online';
            const data = await r.json();
            for (const m of data.models ?? []) {
              models.push({
                id: `${p.id}:${m.name}`,
                name: m.name,
                providerId: p.id,
                providerType: 'ollama',
                kind: 'llm',
              });
            }
          } else {
            providerStatuses[p.id] = 'offline';
          }
        } catch {
          providerStatuses[p.id] = 'offline';
        }
      } else if (p.apiKey) {
        providerStatuses[p.id] = 'online';
        models.push({
          id: `${p.id}:${p.defaultModel || 'default'}`,
          name: p.defaultModel || p.name,
          providerId: p.id,
          providerType: p.type,
          kind: 'cloud',
        });
      }
    }

    // Always include built-in browser/bridge smart upscaler & lineart models
    models.push(
      {
        id: 'builtin:edge-lanczos-4x',
        name: 'AetherSharp Tiled Upscaler (Built-in)',
        providerId: 'local-bridge',
        providerType: 'local-bridge',
        kind: 'upscaler',
        architecture: 'Tiled Edge-Preserving',
      },
      {
        id: 'builtin:realesrgan-x4plus',
        name: 'Real-ESRGAN x4plus / Anime6B (Local)',
        providerId: 'local-bridge',
        providerType: 'local-bridge',
        kind: 'upscaler',
        architecture: 'Real-ESRGAN',
      }
    );

    return { models, providerStatuses };
  }

  public async runTask(
    params: AIGenerationParams,
    provider: AIProviderEndpoint,
    imageDataUrl?: string,
    maskDataUrl?: string,
    bridgeOnline = false,
    signal?: AbortSignal
  ): Promise<AIGenerationResult> {
    // 1. If Python Local AI Bridge is online, route through unified gateway (zero CORS, tiled GPU/CPU, local files!)
    if (bridgeOnline) {
      const endpointMap: Record<AIGenerationParams['mode'], string> = {
        txt2img: '/api/ai/generate',
        img2img: '/api/ai/generate',
        inpaint: '/api/ai/generate',
        outpaint: '/api/ai/generate',
        upscale: '/api/ai/upscale',
        'remove-bg': '/api/ai/remove-bg',
        lineart: '/api/ai/lineart',
        'prompt-enhance': '/api/ai/prompt-enhance',
      };

      const res = await fetch(`${this.bridgeUrl}${endpointMap[params.mode]}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          params,
          provider,
          image: imageDataUrl,
          mask: maskDataUrl,
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`AI Bridge Error (${res.status}): ${errText}`);
      }
      return (await res.json()) as AIGenerationResult;
    }

    // 2. Standalone Browser Mode (direct calls without Python backend)
    if (params.mode === 'upscale' && imageDataUrl) {
      const upscaled = await this.browserSharpUpscale(imageDataUrl, params.upscaleFactor);
      return {
        images: [upscaled.dataUrl],
        width: upscaled.width,
        height: upscaled.height,
        providerUsed: 'Browser High-Quality Multi-Pass Upscaler',
        info: 'Start backend/run.py for Real-ESRGAN / SwinIR GPU super-resolution.',
      };
    }

    if (params.mode === 'a1111' as never || provider.type === 'a1111') {
      return this.callA1111Direct(params, provider, imageDataUrl, maskDataUrl);
    }

    if (provider.type === 'openai' || provider.type === 'custom') {
      return this.callOpenAICompatibleDirect(params, provider);
    }

    if (params.mode === 'prompt-enhance') {
      return {
        images: [],
        enhancedPrompt: `${params.prompt}, masterpiece, best quality, intricate details, volumetric lighting, balanced composition, ultra-sharp lineart`,
        providerUsed: 'Built-in Prompt Expander',
      };
    }

    throw new Error(
      `Provider "${provider.name}" requires the Local AI Bridge (python3 backend/run.py) or direct API key/CORS enabled.`
    );
  }

  private async callA1111Direct(
    params: AIGenerationParams,
    provider: AIProviderEndpoint,
    imageDataUrl?: string,
    maskDataUrl?: string
  ): Promise<AIGenerationResult> {
    const base = provider.baseUrl.replace(/\/$/, '');
    const isImg = params.mode === 'img2img' || params.mode === 'inpaint';
    const path = isImg ? '/sdapi/v1/img2img' : '/sdapi/v1/txt2img';
    const body: Record<string, unknown> = {
      prompt: params.prompt,
      negative_prompt: params.negativePrompt,
      width: params.width,
      height: params.height,
      steps: params.steps,
      cfg_scale: params.cfgScale,
      sampler_name: params.sampler,
      seed: params.seed,
      batch_size: params.batchSize,
    };
    if (isImg && imageDataUrl) {
      body.init_images = [stripDataPrefix(imageDataUrl)];
      body.denoising_strength = params.denoiseStrength;
    }
    if (params.mode === 'inpaint' && maskDataUrl) {
      body.mask = stripDataPrefix(maskDataUrl);
      body.inpainting_fill = 1;
      body.inpaint_full_res = true;
    }
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`A1111 error: ${res.status}`);
    const data = await res.json();
    const images: string[] = (data.images ?? []).map((b64: string) =>
      b64.startsWith('data:') ? b64 : `data:image/png;base64,${b64}`
    );
    return { images, providerUsed: provider.name };
  }

  private async callOpenAICompatibleDirect(
    params: AIGenerationParams,
    provider: AIProviderEndpoint
  ): Promise<AIGenerationResult> {
    if (!provider.apiKey && provider.type === 'openai') {
      throw new Error('Please set your API key in Models & Providers.');
    }
    const base = provider.baseUrl.replace(/\/$/, '');
    const res = await fetch(`${base}/images/generations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(provider.apiKey ? { Authorization: `Bearer ${provider.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: params.model || provider.defaultModel || 'gpt-image-1',
        prompt: params.prompt,
        n: Math.min(4, params.batchSize),
        size: `${Math.min(1024, params.width)}x${Math.min(1024, params.height)}`,
        response_format: 'b64_json',
      }),
    });
    if (!res.ok) throw new Error(`API error (${res.status}): ${await res.text()}`);
    const data = await res.json();
    const images: string[] = (data.data ?? []).map((item: { b64_json?: string; url?: string }) =>
      item.b64_json ? `data:image/png;base64,${item.b64_json}` : item.url || ''
    );
    return { images: images.filter(Boolean), providerUsed: provider.name };
  }

  /**
   * Browser-side multi-step progressive upscaler with unsharp edge enhancement
   * so upscaling works instantaneously even without the Python backend!
   */
  private async browserSharpUpscale(
    dataUrl: string,
    factor: number
  ): Promise<{ dataUrl: string; width: number; height: number }> {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const el = new Image();
      el.onload = () => res(el);
      el.onerror = rej;
      el.src = dataUrl;
    });

    const targetW = Math.min(8192, Math.round(img.width * factor));
    const targetH = Math.min(8192, Math.round(img.height * factor));

    // Progressive 1.5x steps produce dramatically sharper contours than single-jump scaling
    let cur = document.createElement('canvas');
    cur.width = img.width;
    cur.height = img.height;
    cur.getContext('2d')!.drawImage(img, 0, 0);

    while (cur.width < targetW || cur.height < targetH) {
      const nextW = Math.min(targetW, Math.round(cur.width * 1.5));
      const nextH = Math.min(targetH, Math.round(cur.height * 1.5));
      const next = document.createElement('canvas');
      next.width = nextW;
      next.height = nextH;
      const nCtx = next.getContext('2d')!;
      nCtx.imageSmoothingEnabled = true;
      nCtx.imageSmoothingQuality = 'high';
      nCtx.drawImage(cur, 0, 0, nextW, nextH);
      cur = next;
    }

    // Light unsharp detail pass
    const ctx = cur.getContext('2d', { willReadFrequently: true })!;
    const id = ctx.getImageData(0, 0, cur.width, cur.height);
    const d = id.data;
    const src = new Uint8ClampedArray(d);
    const w = cur.width;
    const h = cur.height;
    const amount = 0.45;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const o = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          const avg = (src[o - 4 + c] + src[o + 4 + c] + src[o - w * 4 + c] + src[o + w * 4 + c]) * 0.25;
          const v = src[o + c] + (src[o + c] - avg) * amount;
          d[o + c] = v < 0 ? 0 : v > 255 ? 255 : v;
        }
      }
    }
    ctx.putImageData(id, 0, 0);
    return { dataUrl: cur.toDataURL('image/png'), width: cur.width, height: cur.height };
  }
}

export const aiClient = new UniversalAIClient();
