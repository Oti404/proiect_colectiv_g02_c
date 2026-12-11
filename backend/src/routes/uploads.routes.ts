import express, { Router } from "express";
import * as uploadsController from "../controllers/uploads.controller.js";
import { requireAuth } from "../middleware/require-auth.js";
import { MAX_IMAGE_BYTES } from "../services/uploads.service.js";

export const uploadsRouter = Router();

// Imaginea se trimite direct ca body (Content-Type: image/jpeg, image/png...), nu multipart.
// requireAuth înainte de parser: fără token nu citim deloc body-ul.
uploadsRouter.post(
  "/images",
  requireAuth,
  express.raw({ type: "image/*", limit: MAX_IMAGE_BYTES }),
  uploadsController.uploadImage,
);

// Public: un <img> nu poate trimite token-ul. Numele fișierelor sunt aleatoare.
uploadsRouter.get("/:file", uploadsController.getUpload);
