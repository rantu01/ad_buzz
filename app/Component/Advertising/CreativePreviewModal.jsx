"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  Bookmark, CircleUserRound, ExternalLink, Heart, Image as ImageIcon, MessageCircle,
  Monitor, MoreHorizontal, RotateCw, Send, Share2, ThumbsUp, UserRound, X,
  Volume2, VolumeX, SkipBack, SkipForward, Play, Pause,
} from "lucide-react";
import {
  formatDate, formatMoney, formatNumber, formatPercent, StatusPill,
} from "./ui";
import { useAdvertisingData } from "./useAdvertising";
import styles from "./CreativePreviewModal.module.css";

const PREVIEW_TABS = [
  { id: "image", label: "Image", icon: ImageIcon },
  { id: "facebook", label: "Facebook Feed", icon: ThumbsUp },
  { id: "instagram", label: "Instagram", icon: Heart },
  { id: "desktop", label: "Desktop", icon: Monitor },
];

const VIDEO_PROXY_ENDPOINT = "/api/advertising/video-proxy";
const ADMIN_VIDEO_PROXY_ENDPOINT = "/api/admin/advertising/video-proxy";

function buildProxyUrl(originalUrl, isAdmin = false, proxyParams = null) {
  if (!originalUrl) return null;
  try {
    const url = new URL(originalUrl);
    // Only proxy Meta CDN URLs
    const hostname = url.hostname.toLowerCase();
    if (
      hostname.includes("facebook") ||
      hostname.includes("fbcdn") ||
      hostname.includes("cdninstagram") ||
      hostname.includes("instagram")
    ) {
      const endpoint = isAdmin ? ADMIN_VIDEO_PROXY_ENDPOINT : VIDEO_PROXY_ENDPOINT;
      const sigQuery =
        proxyParams?.exp && proxyParams?.sig
          ? `&exp=${encodeURIComponent(proxyParams.exp)}&sig=${encodeURIComponent(proxyParams.sig)}`
          : "";
      return `${endpoint}?url=${encodeURIComponent(originalUrl)}${sigQuery}`;
    }
  } catch {
    // Invalid URL, return original
  }
  return originalUrl;
}

function requestMessage(error) {
  const message = String(error || "").toLowerCase();
  if (message.includes("expired") || message.includes("reconnect")) {
    return "The Meta connection needs to be renewed. Ask an administrator to reconnect it.";
  }
  if (message.includes("permission") || message.includes("access")) {
    return "Meta didn't grant access to this ad's creative. Check the connected account permissions.";
  }
  return "Couldn't load this ad's creative. Check your connection and try again.";
}

function PreviewImage({ src, alt, className = "" }) {
  const [state, setState] = useState("loading");
  const [attempt, setAttempt] = useState(0);

  if (state === "error") {
    if (className === styles.avatar) {
      return <div className={`${styles.avatarFallback} ${styles.avatar}`} aria-hidden="true"><UserRound size={17} /></div>;
    }
    return (
      <div className={`${styles.mediaUnavailable} ${className}`}>
        <span>This image couldn&apos;t be loaded.</span>
        <button type="button" onClick={() => { setState("loading"); setAttempt((value) => value + 1); }}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className={`${styles.imageFrame} ${className}`}>
      {state === "loading" && <div className={styles.imageSkeleton} aria-hidden="true" />}
      {/* Meta CDN URLs are dynamic, so native lazy-loaded images avoid requiring a static Next remote-host allowlist. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={attempt}
        src={src}
        alt={alt || ""}
        loading="lazy"
        onLoad={() => setState("loaded")}
        onError={() => setState("error")}
        className={state === "loaded" ? styles.imageLoaded : styles.imageHidden}
      />
    </div>
  );
}

function VideoPlayer({
  src,
  poster,
  proxySrcParams = null,
  proxyPosterParams = null,
  compact = false,
  isAdmin = false,
}) {
  const videoRef = useRef(null);
  const [state, setState] = useState({
    playing: false,
    muted: false,
    currentTime: 0,
    duration: 0,
    buffered: 0,
    error: null,
    waiting: true,
  });

  const proxySrc = buildProxyUrl(src, isAdmin, proxySrcParams);
  const proxyPoster = poster ? buildProxyUrl(poster, isAdmin, proxyPosterParams) : null;

  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      setState((prev) => ({
        ...prev,
        currentTime: video.currentTime,
        duration: video.duration || 0,
        buffered: video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0,
      }));
    }
  }, []);

  const handleProgress = useCallback(() => {
    const video = videoRef.current;
    if (video && video.buffered.length) {
      setState((prev) => ({
        ...prev,
        buffered: video.buffered.end(video.buffered.length - 1),
      }));
    }
  }, []);

  const handleWaiting = useCallback(() => setState((prev) => ({ ...prev, waiting: true })), []);
  const handlePlaying = useCallback(() => setState((prev) => ({ ...prev, waiting: false })), []);
  const handleError = useCallback((e) => {
    const video = videoRef.current;
    setState((prev) => ({
      ...prev,
      error: video?.error?.message || "Video playback failed",
      waiting: false,
    }));
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (state.playing) {
      video.pause();
    } else {
      video.play().catch(() => {});
    }
    setState((prev) => ({ ...prev, playing: !prev.playing }));
  }, [state.playing]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !state.muted;
    setState((prev) => ({ ...prev, muted: !prev.muted }));
  }, [state.muted]);

  const seek = useCallback((time) => {
    const video = videoRef.current;
    if (video) {
      video.currentTime = Math.max(0, Math.min(time, video.duration || 0));
    }
  }, []);

  const skip = useCallback((seconds) => {
    const video = videoRef.current;
    if (video) {
      video.currentTime = Math.max(0, Math.min(video.currentTime + seconds, video.duration || 0));
    }
  }, []);

  const formatTime = (seconds) => {
    if (!seconds || !isFinite(seconds)) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  if (state.error) {
    return (
      <div className={`${styles.mediaUnavailable} ${compact ? styles.mediaCompact : ""}`}>
        <p>Video couldn&apos;t be loaded.</p>
        <a href={src} target="_blank" rel="noopener noreferrer" className={styles.externalLink}>
          Open on Meta <ExternalLink size={12} aria-hidden="true" />
        </a>
      </div>
    );
  }

  return (
    <div className={`${styles.videoWrapper} ${compact ? styles.videoWrapperCompact : ""}`}>
      <video
        ref={videoRef}
        src={proxySrc}
        poster={proxyPoster}
        playsInline
        preload="metadata"
        onTimeUpdate={handleTimeUpdate}
        onProgress={handleProgress}
        onWaiting={handleWaiting}
        onPlaying={handlePlaying}
        onError={handleError}
        onPause={() => setState((prev) => ({ ...prev, playing: false }))}
        onPlay={() => setState((prev) => ({ ...prev, playing: true }))}
        className={`${styles.video} ${compact ? styles.videoCompact : ""}`}
        aria-label="Ad video preview"
        crossOrigin="anonymous"
      />
      <div className={styles.videoControls}>
        <div className={styles.videoProgressBar} onClick={(e) => {
          const video = videoRef.current;
          if (video) {
            const rect = e.currentTarget.getBoundingClientRect();
            const percent = (e.clientX - rect.left) / rect.width;
            seek(percent * (video.duration || 0));
          }
        }}>
          <div
            className={styles.videoBuffered}
            style={{ width: state.duration ? `${(state.buffered / state.duration) * 100}%` : "0%" }}
          />
          <div
            className={styles.videoPlayed}
            style={{ width: state.duration ? `${(state.currentTime / state.duration) * 100}%` : "0%" }}
          />
          <div className={styles.videoThumb} style={{ left: state.duration ? `${(state.currentTime / state.duration) * 100}%` : "0%" }} />
        </div>
        <div className={styles.videoControlsRow}>
          <button
            type="button"
            className={styles.videoControlBtn}
            onClick={() => skip(-10)}
            aria-label="Rewind 10 seconds"
            disabled={!state.duration}
          >
            <SkipBack size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.videoControlBtn}
            onClick={togglePlay}
            aria-label={state.playing ? "Pause" : "Play"}
          >
            {state.playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={styles.videoControlBtn}
            onClick={() => skip(10)}
            aria-label="Forward 10 seconds"
            disabled={!state.duration}
          >
            <SkipForward size={16} aria-hidden="true" />
          </button>
          <div className={styles.videoTime}>
            <span>{formatTime(state.currentTime)}</span> / <span>{formatTime(state.duration)}</span>
          </div>
          <div className={styles.videoSpacer} />
          <button
            type="button"
            className={styles.videoControlBtn}
            onClick={toggleMute}
            aria-label={state.muted ? "Unmute" : "Mute"}
          >
            {state.muted ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
          </button>
        </div>
      </div>
      {state.waiting && !state.playing && !state.error && (
        <div className={styles.videoLoading} aria-hidden="true">
          <div className={styles.spinner} />
        </div>
      )}
    </div>
  );
}

function CreativeMedia({ media = [], compact = false, isAdmin = false }) {
  if (!media.length) {
    return <div className={styles.mediaUnavailable}>Creative media isn&apos;t available from Meta for this ad.</div>;
  }

  return (
    <div className={`${styles.mediaGrid} ${media.length > 1 ? styles.mediaGridMultiple : ""}`}>
      {media.map((asset, index) => (
        <div className={styles.mediaItem} key={`${asset.src || asset.poster || "asset"}-${index}`}>
          {asset.type === "video" && asset.src ? (
            <VideoPlayer
              src={asset.src}
              poster={asset.poster}
              proxySrcParams={asset.proxySrcParams}
              proxyPosterParams={asset.proxyPosterParams}
              compact={compact}
              isAdmin={isAdmin}
            />
          ) : asset.src || asset.poster ? (
            <PreviewImage
              src={asset.src || asset.poster}
              alt={asset.alt || "Ad creative"}
              className={compact ? styles.mediaCompact : ""}
            />
          ) : (
            <div className={styles.mediaUnavailable}>
              {asset.type === "video" ? "Meta provided no playable video source or thumbnail." : "This creative asset isn&apos;t available."}
            </div>
          )}
          {asset.type === "video" && !asset.src && asset.poster && (
            <p className={styles.videoNote}>Showing the available video thumbnail.</p>
          )}
        </div>
      ))}
    </div>
  );
}

function AdCopy({ text, expanded, onToggle, className = "" }) {
  if (!text) return null;
  const canExpand = text.length > 200;
  const shown = !canExpand || expanded ? text : `${text.slice(0, 200).trimEnd()}…`;

  return (
    <p className={className}>
      {shown}
      {canExpand && (
        <button type="button" className={styles.seeMore} aria-expanded={expanded} onClick={onToggle}>
          {expanded ? "See less" : "See more"}
        </button>
      )}
    </p>
  );
}

function PlacementPreview({ placement, preview, expanded, onToggle, isAdmin = false }) {
  const creative = preview?.creative || {};
  const pageName = creative.pageName || "Facebook ad";
  const instagramName = creative.instagramUsername ? `@${creative.instagramUsername.replace(/^@/, "")}` : "Instagram ad";
  const media = creative.media || [];
  const action = creative.callToAction;

  if (placement === "image") {
    return (
      <div className={styles.assetPreview}>
        <div className={styles.previewLabel}>
          <span>Creative assets</span>
          <span>{creative.format || "Unavailable"}</span>
        </div>
        <CreativeMedia media={media} isAdmin={isAdmin} />
      </div>
    );
  }

  if (placement === "facebook") {
    return (
      <article className={styles.socialCard} aria-label="Facebook Feed best-effort preview">
        <div className={styles.socialHeader}>
          {creative.pagePicture ? (
            <PreviewImage key={creative.pagePicture} src={creative.pagePicture} alt="" className={styles.avatar} />
          ) : <div className={styles.avatarFallback} aria-hidden="true"><UserRound size={17} /></div>}
          <div className={styles.socialIdentity}>
            <strong>{pageName}</strong>
            <span>Sponsored · Facebook</span>
          </div>
          <span className={styles.moreButton} aria-hidden="true">
            <MoreHorizontal size={19} aria-hidden="true" />
          </span>
        </div>
        <AdCopy text={creative.primaryText} expanded={expanded} onToggle={onToggle} className={styles.feedCopy} />
        {!creative.primaryText && <p className={styles.unavailableCopy}>Primary text isn&apos;t available from Meta.</p>}
        <CreativeMedia media={media} compact isAdmin={isAdmin} />
        {(creative.headline || creative.description || action) && (
          <div className={styles.linkPreview}>
            <div className={styles.linkText}>
              {creative.destinationUrl && <span>{new URL(creative.destinationUrl).hostname}</span>}
              {creative.headline && <strong>{creative.headline}</strong>}
              {creative.description && <p>{creative.description}</p>}
            </div>
            {action && <span className={styles.ctaButton}>{action}</span>}
          </div>
        )}
        <div className={styles.socialActions} aria-label="Facebook interaction layout">
          <span><ThumbsUp size={15} aria-hidden="true" /> Like</span>
          <span><MessageCircle size={15} aria-hidden="true" /> Comment</span>
          <span><Share2 size={15} aria-hidden="true" /> Share</span>
        </div>
      </article>
    );
  }

  if (placement === "instagram") {
    return (
      <article className={styles.instagramCard} aria-label="Instagram best-effort preview">
        <div className={styles.instagramHeader}>
          {creative.instagramPicture ? (
            <PreviewImage key={creative.instagramPicture} src={creative.instagramPicture} alt="" className={styles.avatar} />
          ) : <div className={styles.avatarFallback} aria-hidden="true"><CircleUserRound size={17} /></div>}
          <strong>{instagramName}</strong>
          <span>Sponsored</span>
          <MoreHorizontal size={18} aria-hidden="true" />
        </div>
        <CreativeMedia media={media} compact isAdmin={isAdmin} />
        <div className={styles.instagramActions}>
          <div>
            <Heart size={20} aria-hidden="true" />
            <MessageCircle size={20} aria-hidden="true" />
            <Send size={19} aria-hidden="true" />
          </div>
          <Bookmark size={19} aria-hidden="true" />
        </div>
        <div className={styles.instagramCaption}>
          {creative.primaryText ? (
            <AdCopy text={creative.primaryText} expanded={expanded} onToggle={onToggle} className={styles.captionCopy} />
          ) : <p className={styles.unavailableCopy}>Caption isn&apos;t available from Meta.</p>}
        </div>
        {action && <div className={styles.instagramCta}>{action}</div>}
      </article>
    );
  }

  return (
    <article className={styles.desktopCard} aria-label="Desktop placement best-effort preview">
      <div className={styles.desktopIdentity}>
        {creative.pagePicture ? (
          <PreviewImage key={creative.pagePicture} src={creative.pagePicture} alt="" className={styles.avatar} />
        ) : <div className={styles.avatarFallback} aria-hidden="true"><UserRound size={17} /></div>}
        <div className={styles.socialIdentity}>
          <strong>{pageName}</strong>
          <span>Sponsored · Desktop</span>
        </div>
      </div>
      <AdCopy text={creative.primaryText} expanded={expanded} onToggle={onToggle} className={styles.desktopCopy} />
      {!creative.primaryText && <p className={styles.unavailableCopy}>Primary text isn&apos;t available from Meta.</p>}
      <CreativeMedia media={media} compact isAdmin={isAdmin} />
      {(creative.headline || creative.description || action) && (
        <div className={styles.desktopLinkInfo}>
          <div>
            {creative.headline && <strong>{creative.headline}</strong>}
            {creative.description && <p>{creative.description}</p>}
          </div>
          {action && <span className={styles.ctaButton}>{action}</span>}
        </div>
      )}
    </article>
  );
}

function DetailList({ items }) {
  const availableItems = items.filter(([, value]) => value != null && value !== "");
  if (!availableItems.length) return <p className={styles.noDetails}>Meta hasn&apos;t provided these details for this ad.</p>;

  return (
    <dl className={styles.detailList}>
      {availableItems.map(([label, value]) => (
        <div className={styles.detailRow} key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function PreviewSkeleton() {
  return (
    <div className={styles.skeletonPreview} role="status" aria-label="Loading ad preview">
      <div className={styles.skeletonLine} />
      <div className={styles.skeletonMedia} />
      <div className={styles.skeletonLineShort} />
      <div className={styles.skeletonLine} />
    </div>
  );
}

export default function CreativePreviewModal({ ad, accountId, admin = false, currency = "USD", onClose }) {
  const dialogRef = useRef(null);
  const tabRefs = useRef([]);
  const [placement, setPlacement] = useState("image");
  const [expanded, setExpanded] = useState(false);
  const endpoint = admin ? "/api/admin/advertising/creative" : "/api/advertising/creative";
  const params = new URLSearchParams({ accountId: accountId || "", adId: ad?.id || "" });
  const url = ad && accountId ? `${endpoint}?${params.toString()}` : "";
  const { data, loading, error, reload } = useAdvertisingData(url, { enabled: Boolean(ad && accountId) });
  const preview = data?.preview || null;
  const adDetails = preview?.ad || {};
  const creative = preview?.creative || {};
  const activeTab = PREVIEW_TABS.find((tab) => tab.id === placement) || PREVIEW_TABS[0];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (ad && dialog && !dialog.open) dialog.showModal();
  }, [ad]);

  const closeDialog = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    else onClose?.();
  };

  const handleTabKeyDown = (event, index) => {
    let nextIndex = index;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % PREVIEW_TABS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + PREVIEW_TABS.length) % PREVIEW_TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = PREVIEW_TABS.length - 1;
    else return;
    event.preventDefault();
    const next = PREVIEW_TABS[nextIndex];
    setPlacement(next.id);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="creative-preview-title"
      onClose={() => onClose?.()}
      onClick={(event) => {
        if (event.target === dialogRef.current) closeDialog();
      }}
    >
      <div className={styles.shell}>
        <header className={styles.header}>
          <div className={styles.headerTop}>
            <div className={styles.titleBlock}>
              <span className={styles.eyebrow}>Creative Preview</span>
              <div className={styles.titleLine}>
                <h2 id="creative-preview-title">{ad?.name || "Selected ad"}</h2>
                <StatusPill status={adDetails.status || ad?.effectiveStatus || ad?.status} />
              </div>
              <p className={styles.adIdentifier}>Ad ID {ad?.id || "—"}</p>
            </div>
            <button type="button" className={styles.closeButton} aria-label="Close creative preview" onClick={closeDialog}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <div className={styles.metrics} role="group" aria-label="Ad performance">
            <div><span>Spend</span><strong>{formatMoney(ad?.amountSpent, currency)}</strong></div>
            <div><span>Results</span><strong>{formatNumber(ad?.results)}</strong></div>
            <div><span>CTR</span><strong>{formatPercent(ad?.ctr)}</strong></div>
            <div><span>ROAS</span><strong>{ad?.roas == null ? "—" : `${Number(ad.roas).toFixed(2)}x`}</strong></div>
          </div>
        </header>

        <div className={styles.content}>
          <section className={styles.previewColumn} aria-label="Ad placement preview">
            <div className={styles.tabBar} role="tablist" aria-label="Preview placement">
              {PREVIEW_TABS.map(({ id, label, icon: Icon }, index) => (
                <button
                  type="button"
                  key={id}
                  ref={(node) => { tabRefs.current[index] = node; }}
                  role="tab"
                  id={`creative-tab-${id}`}
                  aria-selected={placement === id}
                  aria-controls="creative-preview-panel"
                  tabIndex={placement === id ? 0 : -1}
                  className={`${styles.tab} ${placement === id ? styles.tabActive : ""}`}
                  onClick={() => setPlacement(id)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div
              className={styles.previewPanel}
              role="tabpanel"
              id="creative-preview-panel"
              aria-labelledby={`creative-tab-${activeTab.id}`}
              tabIndex={0}
            >
              {placement !== "image" && (
                <p className={styles.bestEffortNote}>
                  Best-effort Adsbuzz preview · composed from Meta creative data, not a native Meta placement render.
                </p>
              )}
              {loading && !preview ? <PreviewSkeleton /> : error ? (
                <div className={styles.errorState} role="alert">
                  <p>{requestMessage(error)}</p>
                  <button type="button" onClick={reload}><RotateCw size={14} aria-hidden="true" /> Try again</button>
                </div>
              ) : (
                <PlacementPreview
                  placement={placement}
                  preview={preview}
                  expanded={expanded}
                  onToggle={() => setExpanded((value) => !value)}
                  isAdmin={admin}
                />
              )}
              {!loading && preview && !error && !creative.media?.length && placement !== "image" && (
                <p className={styles.assetNotice}>Meta didn&apos;t provide a media asset for this ad. Other available creative details are shown.</p>
              )}
            </div>
          </section>

          <aside className={styles.detailsColumn} aria-label="Ad information">
            {loading && !preview ? (
              <div className={styles.detailsSkeleton} role="status" aria-label="Loading ad information">
                <div className={styles.skeletonLineShort} />
                <div className={styles.skeletonLine} />
                <div className={styles.skeletonLine} />
                <div className={styles.skeletonLineShort} />
              </div>
            ) : error && !preview ? (
              <section className={styles.infoCard}>
                <h3>Ad information</h3>
                <p className={styles.infoError}>{requestMessage(error)}</p>
              </section>
            ) : (
              <>
                {preview?.hasPartialData && (
                  <p className={styles.assetNotice}>
                    Some optional Meta profile or placement fields couldn&apos;t be loaded and have been omitted.
                  </p>
                )}
                <section className={styles.infoCard}>
                  <div className={styles.infoHeading}>
                    <h3>What this ad promotes</h3>
                    <span>{creative.format || "—"}</span>
                  </div>
                  {creative.primaryText ? (
                    <AdCopy text={creative.primaryText} expanded={expanded} onToggle={() => setExpanded((value) => !value)} className={styles.primaryText} />
                  ) : <p className={styles.noDetails}>Primary text isn&apos;t available from Meta.</p>}
                  <DetailList items={[
                    ["Headline", creative.headline],
                    ["Description", creative.description],
                    ["Call to action", creative.callToAction],
                    ["Destination URL", creative.destinationUrl && (
                      <a href={creative.destinationUrl} target="_blank" rel="noopener noreferrer" key="destination">
                        {creative.destinationUrl} <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    )],
                  ]} />
                </section>

                <section className={styles.infoCard}>
                  <h3>Details</h3>
                  <DetailList items={[
                    ["Ad ID", adDetails.id],
                    ["Creative ID", creative.id],
                    ["Ad set", adDetails.adSetName],
                    ["Campaign", adDetails.campaignName],
                    ["Created", adDetails.createdAt && formatDate(adDetails.createdAt)],
                    ["Last updated", adDetails.updatedAt && formatDate(adDetails.updatedAt)],
                    ["Instagram post", creative.instagramPostUrl && (
                      <a href={creative.instagramPostUrl} target="_blank" rel="noopener noreferrer" key="instagram-post">
                        Open post <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    )],
                    ["Facebook share preview", creative.facebookPostUrl && (
                      <a href={creative.facebookPostUrl} target="_blank" rel="noopener noreferrer" key="facebook-post">
                        Open preview <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    )],
                  ]} />
                </section>
              </>
            )}
          </aside>
        </div>
      </div>
    </dialog>
  );
}
