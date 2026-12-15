/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Image as ImageIcon, Upload, Link as LinkIcon, Trash2, AlertCircle } from 'lucide-react';

interface ImagePickerFieldProps {
  label?: string;
  value: string;
  onChange: (nextUrl: string) => void;
  placeholder?: string;
}

interface ImagePickerFieldState {
  uploadError: string;
  previewBroken: boolean;
  isProcessing: boolean;
}

/**
 * Componente OOP reutilizable para incorporar imágenes por archivo local (optimizado en canvas)
 * o mediante URL segura (https/http/ruta local).
 */
export class ImagePickerField extends React.Component<ImagePickerFieldProps, ImagePickerFieldState> {
  private static readonly MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
  private static readonly MAX_DIMENSION_PX = 480;
  private fileInputRef = React.createRef<HTMLInputElement>();

  constructor(props: ImagePickerFieldProps) {
    super(props);
    this.state = {
      uploadError: '',
      previewBroken: false,
      isProcessing: false,
    };
  }

  public componentDidUpdate(prevProps: ImagePickerFieldProps): void {
    if (prevProps.value !== this.props.value && this.state.previewBroken) {
      this.setState({ previewBroken: false });
    }
  }

  public static isSafeImageUrl(url: string): boolean {
    const trimmed = url.trim();
    if (!trimmed) return true;
    if (/^https?:\/\/\S+/i.test(trimmed)) return true;
    if (/^\/\S*/.test(trimmed)) return true;
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
      return true;
    }
    return false;
  }

  private resizeAndEncodeImage(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
      reader.onload = () => {
        const resultStr = typeof reader.result === 'string' ? reader.result : '';
        if (!resultStr) {
          reject(new Error('Archivo de imagen vacío.'));
          return;
        }

        const img = new window.Image();
        img.onerror = () => reject(new Error('El archivo no corresponde a una imagen válida.'));
        img.onload = () => {
          const maxDim = ImagePickerField.MAX_DIMENSION_PX;
          let targetW = img.width || maxDim;
          let targetH = img.height || maxDim;

          if (targetW > maxDim || targetH > maxDim) {
            const ratio = Math.min(maxDim / targetW, maxDim / targetH);
            targetW = Math.max(1, Math.round(targetW * ratio));
            targetH = Math.max(1, Math.round(targetH * ratio));
          }

          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(resultStr);
            return;
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
          const encoded = canvas.toDataURL(outputMime, 0.82);
          resolve(encoded);
        };
        img.src = resultStr;
      };
      reader.readAsDataURL(file);
    });
  }

  private handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      this.setState({ uploadError: 'Selecciona un archivo de imagen válido (PNG, JPG o WebP).' });
      return;
    }

    if (file.size > ImagePickerField.MAX_FILE_BYTES) {
      this.setState({ uploadError: 'La imagen supera el máximo permitido de 5 MB.' });
      return;
    }

    this.setState({ isProcessing: true, uploadError: '', previewBroken: false });
    try {
      const dataUrl = await this.resizeAndEncodeImage(file);
      this.props.onChange(dataUrl);
      this.setState({ isProcessing: false });
    } catch (err: any) {
      this.setState({
        isProcessing: false,
        uploadError: err?.message || 'Error al procesar la imagen.',
      });
    }
  };

  private handleUrlChange = (rawUrl: string): void => {
    if (rawUrl.trim() && !ImagePickerField.isSafeImageUrl(rawUrl)) {
      this.setState({
        uploadError: 'Ingresa una URL válida que comience con https://, http:// o sube un archivo.',
      });
    } else {
      this.setState({ uploadError: '', previewBroken: false });
    }
    this.props.onChange(rawUrl);
  };

  public render(): React.ReactNode {
    const { label = 'Imagen del Ítem (Opcional)', value, onChange, placeholder } = this.props;
    const { uploadError, previewBroken, isProcessing } = this.state;
    const hasImage = Boolean(value && value.trim()) && ImagePickerField.isSafeImageUrl(value);

    return (
      <div className="space-y-2">
        <label className="text-slate-500 dark:text-slate-400 font-bold uppercase text-[9px] block">
          {label}
        </label>

        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#12233B] border border-slate-200 dark:border-[#243D63] space-y-2.5">
          <div className="flex items-center gap-3">
            {/* MINIATURA PREVIEW */}
            <div className="w-16 h-16 rounded-xl bg-white dark:bg-[#0D1A2D] border border-slate-200 dark:border-[#243D63] flex items-center justify-center overflow-hidden shrink-0">
              {hasImage && !previewBroken ? (
                <img
                  src={value}
                  alt="Vista previa"
                  onError={() => this.setState({ previewBroken: true })}
                  className="w-full h-full object-cover"
                />
              ) : (
                <ImageIcon className="w-6 h-6 text-slate-300 dark:text-slate-600" />
              )}
            </div>

            {/* CONTROLES CARGA / QUITAR */}
            <div className="flex-1 space-y-2 min-w-0">
              <div className="flex flex-wrap gap-1.5">
                <input
                  ref={this.fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={this.handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => this.fileInputRef.current?.click()}
                  className="px-3 py-1.5 bg-navy-800 hover:bg-navy-700 dark:bg-navy-600 dark:hover:bg-navy-500 text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isProcessing ? 'Procesando...' : 'Subir Imagen'}</span>
                </button>

                {value && (
                  <button
                    type="button"
                    onClick={() => {
                      this.setState({ uploadError: '', previewBroken: false });
                      onChange('');
                    }}
                    className="px-2.5 py-1.5 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Quitar</span>
                  </button>
                )}
              </div>

              <div className="relative">
                <LinkIcon className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={placeholder || 'O pega la URL de una imagen (https://...)'}
                  value={value.startsWith('data:image/') ? '' : value}
                  onChange={e => this.handleUrlChange(e.target.value)}
                  className="w-full bg-white dark:bg-[#0D1A2D] border border-slate-200 dark:border-[#243D63] rounded-lg pl-8 pr-2.5 py-1.5 text-[11px] text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:border-navy-600 dark:focus:border-navy-400"
                />
              </div>
              {value.startsWith('data:image/') && (
                <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold block">
                  ✓ Imagen local cargada y optimizada
                </span>
              )}
            </div>
          </div>

          {uploadError && (
            <div className="text-[11px] text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}
        </div>
      </div>
    );
  }
}
