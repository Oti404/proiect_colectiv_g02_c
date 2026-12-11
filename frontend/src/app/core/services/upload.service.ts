import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../api/api.service';
import { ApiError } from '../api/api.types';

/** Tipurile acceptate de `POST /uploads/images` (backend-ul verifică și conținutul). */
export const UPLOAD_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const;
export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

/** Răspunsul de la `POST /uploads/images`. */
export interface UploadedImage {
  url: string;
}

/**
 * Încărcarea imaginilor (avatar, poza câinelui, poza unei postări).
 * Fișierul se trimite chiar ca body; `HttpClient` pune `Content-Type` din `file.type`.
 * URL-ul primit (`/api/uploads/...`) se salvează apoi în `avatarUrl` / `photoUrl` / `imageUrl`.
 */
@Injectable({ providedIn: 'root' })
export class UploadService {
  private readonly api = inject(ApiService);

  uploadImage(file: Blob): Observable<UploadedImage> {
    return this.api.post<UploadedImage>('/uploads/images', file);
  }
}

/** Verificarea din browser, înainte de upload. `null` = fișierul e în regulă. */
export function validateImageFile(file: File): string | null {
  if (!(UPLOAD_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return 'Choose a JPEG, PNG, GIF or WebP image.';
  }
  if (file.size > UPLOAD_MAX_BYTES) return 'The image must be at most 5 MB.';
  return null;
}

export function uploadErrorMessage(err: unknown): string {
  const error = err instanceof ApiError ? err : ApiError.from(err);
  switch (error.code) {
    case 'UNSUPPORTED_IMAGE':
      return 'This file is not a JPEG, PNG, GIF or WebP image.';
    case 'PAYLOAD_TOO_LARGE':
      return 'The image must be at most 5 MB.';
    case 'UNAUTHORIZED':
      return 'Your session expired. Please sign in again.';
    default:
      return error.status === 0
        ? 'Could not reach the server. Check your connection and try again.'
        : 'Could not upload the image. Please try again.';
  }
}
