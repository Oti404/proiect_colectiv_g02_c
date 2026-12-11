import { Component, DestroyRef, forwardRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { finalize } from 'rxjs';
import {
  UPLOAD_IMAGE_TYPES,
  UploadService,
  uploadErrorMessage,
  validateImageFile,
} from '../../core/services/upload.service';

/**
 * Alegerea unei imagini: fișierul se încarcă imediat (`POST /uploads/images`), iar valoarea
 * controlului devine URL-ul primit (`''` = fără imagine). Se folosește ca orice control:
 *
 *   <app-image-picker inputId="dog-photo" label="Photo" formControlName="photoUrl" />
 *
 * `uploadingChange` anunță formularul cât timp upload-ul e în curs (ca să nu trimită fără poză).
 */
@Component({
  selector: 'app-image-picker',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => ImagePickerComponent),
      multi: true,
    },
  ],
  template: `
    <div class="image-picker" [class.round]="shape() === 'round'">
      <div class="preview" [class.empty]="!value()">
        @if (value(); as src) {
          <img [src]="src" [alt]="previewAlt()" />
        } @else {
          <span aria-hidden="true">{{ shape() === 'round' ? '👤' : '📷' }}</span>
        }
      </div>

      <div class="controls">
        <label
          class="btn btn-sm picker-btn"
          [class.disabled]="disabled() || uploading()"
          [for]="inputId()"
        >
          {{ uploading() ? 'Uploading…' : value() ? 'Change ' + label() : 'Upload ' + label() }}
        </label>
        <input
          #fileInput
          class="file-input"
          type="file"
          [id]="inputId()"
          [accept]="accept"
          [disabled]="disabled() || uploading()"
          (change)="onFileSelected(fileInput)"
        />
        @if (value() && !uploading()) {
          <button
            type="button"
            class="btn btn-sm remove-btn"
            [disabled]="disabled()"
            (click)="remove()"
          >
            Remove
          </button>
        }
        <span class="hint">JPEG, PNG, GIF or WebP, up to 5 MB.</span>
        @if (error(); as message) {
          <span class="error-text" role="alert">{{ message }}</span>
        }
      </div>
    </div>
  `,
  styles: `
    .image-picker {
      display: flex;
      align-items: center;
      gap: 0.9rem;
      flex-wrap: wrap;
    }
    .preview {
      width: 96px;
      height: 96px;
      flex: none;
      border-radius: var(--radius-sm);
      border: 1px solid var(--color-border);
      background: var(--color-surface-subtle);
      overflow: hidden;
      display: grid;
      place-items: center;
      font-size: 1.8rem;
    }
    .round .preview {
      border-radius: var(--radius-full);
    }
    .preview img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem 0.5rem;
      min-width: 0;
    }
    .picker-btn,
    .remove-btn {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      color: var(--color-green-dark);
      cursor: pointer;
    }
    .picker-btn:hover,
    .remove-btn:hover:not(:disabled) {
      background: var(--color-surface-subtle);
    }
    .picker-btn.disabled {
      opacity: 0.6;
      pointer-events: none;
    }
    .controls:has(.file-input:focus-visible) .picker-btn {
      outline: 2px solid var(--color-border-focus);
      outline-offset: 2px;
    }
    .file-input {
      position: absolute;
      width: 1px;
      height: 1px;
      opacity: 0;
      overflow: hidden;
    }
    .hint {
      flex-basis: 100%;
      font-size: 0.8rem;
      color: var(--color-text-subtle);
    }
    .error-text {
      flex-basis: 100%;
    }
  `,
})
export class ImagePickerComponent implements ControlValueAccessor {
  private readonly uploads = inject(UploadService);
  private readonly destroyRef = inject(DestroyRef);

  readonly inputId = input.required<string>();
  /** Ce reprezintă imaginea, în textul butoanelor: „Upload photo”, „Change photo”. */
  readonly label = input('photo');
  readonly shape = input<'square' | 'round'>('square');
  readonly previewAlt = input('Selected image');
  readonly uploadingChange = output<boolean>();

  readonly accept = UPLOAD_IMAGE_TYPES.join(',');
  readonly value = signal('');
  readonly uploading = signal(false);
  readonly error = signal<string | null>(null);
  readonly disabled = signal(false);

  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(value: string | null | undefined): void {
    this.value.set(value ?? '');
    this.error.set(null);
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  onFileSelected(fileInput: HTMLInputElement): void {
    const file = fileInput.files?.[0];
    // Golim input-ul, ca aceeași poză să poată fi aleasă din nou după „Remove”.
    fileInput.value = '';
    if (!file) return;
    this.onTouched();

    const invalid = validateImageFile(file);
    if (invalid) {
      this.error.set(invalid);
      return;
    }

    this.error.set(null);
    this.setUploading(true);
    this.uploads
      .uploadImage(file)
      .pipe(
        finalize(() => this.setUploading(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ url }) => this.setValue(url),
        error: (err: unknown) => this.error.set(uploadErrorMessage(err)),
      });
  }

  remove(): void {
    this.error.set(null);
    this.onTouched();
    this.setValue('');
  }

  private setValue(url: string): void {
    this.value.set(url);
    this.onChange(url);
  }

  private setUploading(uploading: boolean): void {
    this.uploading.set(uploading);
    this.uploadingChange.emit(uploading);
  }
}
