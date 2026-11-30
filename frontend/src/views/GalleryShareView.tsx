"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { ArrowRight, Download, Loader2, X, ZoomIn } from "lucide-react";
import { toUploadUrl } from "@/lib/api";
import { downloadImage, downloadImages, filenameFor } from "@/lib/downloadImages";
import { GalleryShareView as GalleryShareData } from "@/models";

interface GalleryShareViewProps {
  share: GalleryShareData;
}

export function GalleryShareView({ share }: GalleryShareViewProps) {
  const [zoomedIndex, setZoomedIndex] = useState<number | null>(null);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);

  const downloadOne = (index: number) => {
    const image = share.images[index];
    downloadImage(toUploadUrl(image.url), filenameFor(share.productName, index, image.url)).catch(() =>
      toast.error("Failed to download image")
    );
  };

  const downloadAll = async () => {
    setIsDownloadingAll(true);
    try {
      await downloadImages(
        share.images.map((img, i) => ({
          url: toUploadUrl(img.url),
          filename: filenameFor(share.productName, i, img.url),
        }))
      );
    } catch {
      toast.error("Failed to download some images");
    } finally {
      setIsDownloadingAll(false);
    }
  };

  useEffect(() => {
    if (zoomedIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setZoomedIndex(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [zoomedIndex]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{share.productName}</h1>
          <p className="mt-1 text-sm text-muted">{share.images.length} photo{share.images.length === 1 ? "" : "s"} shared with you</p>
        </div>
        {share.allowDownload && (
          <button
            type="button"
            onClick={downloadAll}
            disabled={isDownloadingAll}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
          >
            {isDownloadingAll ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            Download all
          </button>
        )}
      </div>

      <p className="mt-4 text-xs text-muted">
        Photos are blurred until you click one to view it full-size.
        {!share.allowDownload && " Downloading has been turned off for this link."}
      </p>

      <div className="mt-2 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
        {share.images.map((image, i) => (
          <div key={image.id} className="overflow-hidden rounded-lg border border-border">
            <button
              type="button"
              onClick={() => setZoomedIndex(i)}
              className="group relative block aspect-square w-full cursor-zoom-in overflow-hidden bg-primary/5"
              aria-label={`View photo ${i + 1} of ${share.images.length} full-size`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- public share page, arbitrary Cloudinary/local URLs */}
              <img
                src={toUploadUrl(image.url)}
                alt=""
                className="h-full w-full scale-110 object-cover blur-md transition-all duration-200 group-hover:blur-sm"
              />
              <span className="absolute left-1.5 top-1.5 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white">
                {i + 1}
              </span>
              <span className="absolute inset-0 flex items-center justify-center bg-black/10 transition-colors duration-150 group-hover:bg-black/30">
                <ZoomIn size={28} className="text-white drop-shadow" />
              </span>
            </button>
            {share.allowDownload && (
              <button
                type="button"
                onClick={() => downloadOne(i)}
                className="flex w-full items-center justify-center gap-1.5 border-t border-border py-1.5 text-xs text-muted hover:bg-primary/5 hover:text-foreground"
              >
                <Download size={12} />
                Download
              </button>
            )}
          </div>
        ))}
      </div>

      {share.productId && (
        <Link
          href={`/shop/${share.productId}`}
          className="group mt-10 flex items-center justify-between gap-4 rounded-lg border border-primary/30 bg-primary/5 px-5 py-4 transition-colors hover:bg-primary/10"
        >
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-primary">Like what you see?</p>
            <p className="mt-0.5 text-base font-semibold">Buy {share.productName} on our website</p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-transform group-hover:translate-x-0.5">
            Visit product page
            <ArrowRight size={14} />
          </span>
        </Link>
      )}

      {zoomedIndex !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setZoomedIndex(null)}
        >
          <button
            type="button"
            onClick={() => setZoomedIndex(null)}
            aria-label="Close zoomed image"
            className="absolute right-4 top-4 rounded-full bg-black/50 p-2 text-white hover:bg-black/70"
          >
            <X size={20} />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element -- public share page, arbitrary Cloudinary/local URLs */}
          <img
            src={toUploadUrl(share.images[zoomedIndex].url)}
            alt=""
            draggable={share.allowDownload}
            onContextMenu={share.allowDownload ? undefined : (e) => e.preventDefault()}
            className="max-h-full max-w-full cursor-zoom-out rounded-md object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
