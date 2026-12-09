function safeUrl(value, { httpsOnly = false } = {}) {
  if (!value) return null;
  try {
    const url = new URL(String(value));
    if (!["https:", ...(httpsOnly ? [] : ["http:"])].includes(url.protocol)) return null;
    if (url.username || url.password) return null;
    url.searchParams.delete("access_token");
    return url.toString();
  } catch {
    return null;
  }
}

function firstUrl(...values) {
  for (const value of values) {
    const url = safeUrl(value, { httpsOnly: true });
    if (url) return url;
  }
  return null;
}

function humanize(value) {
  return String(value || "")
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function parseObject(value) {
  if (value && typeof value === "object") return value;
  if (typeof value !== "string") return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function toCreativePreview({
  ad = {},
  creative = {},
  video = null,
  storyPost = null,
  instagramMedia = null,
  page = null,
  instagram = null,
  imageUrls = {},
  unavailableOptional = [],
} = {}) {
  const spec = creative.object_story_spec || {};
  const assetFeedSpec = parseObject(creative.asset_feed_spec);
  const story = spec.link_data || spec.video_data || spec.photo_data || spec.template_data || spec.text_data || storyPost || {};
  const children = Array.isArray(story.child_attachments) ? story.child_attachments : [];
  const postAttachments = Array.isArray(storyPost?.attachments?.data) ? storyPost.attachments.data : [];
  const postChildren = Array.isArray(postAttachments[0]?.subattachments?.data)
    ? postAttachments[0].subattachments.data
    : [];
  const postVideos = postAttachments.filter((asset) => firstUrl(asset.media?.source));
  const assets = children.length
    ? children
    : Array.isArray(assetFeedSpec.images) && assetFeedSpec.images.length
      ? assetFeedSpec.images
      : postChildren.length ? postChildren : postAttachments;
  const videoId = creative.video_id || spec.video_data?.video_id || (instagramMedia?.media_type === "VIDEO" ? instagramMedia.id : null);
  const media = [];

  if (videoId) {
    media.push({
      type: "video",
      src: firstUrl(video?.source, instagramMedia?.media_url),
      poster: firstUrl(video?.picture, spec.video_data?.image_url, creative.thumbnail_url, creative.image_url, instagramMedia?.thumbnail_url),
    });
  } else if (postVideos.length) {
    for (const asset of postVideos) {
      media.push({
        type: "video",
        src: firstUrl(asset.media?.source),
        poster: firstUrl(asset.media?.image?.src),
      });
    }
  } else {
    for (const asset of assets) {
      const hash = asset.image_hash || asset.hash;
      const src = firstUrl(asset.picture, asset.image_url, asset.url, asset.media?.image?.src, asset.media?.source, imageUrls[hash]);
      if (src) media.push({ type: "image", src, alt: creative.name || ad.name || "Ad creative" });
    }

    if (!media.length) {
      const hash = creative.image_hash || story.image_hash;
      const src = firstUrl(
        story.picture,
        story.full_picture,
        creative.image_url,
        creative.thumbnail_url,
        instagramMedia?.media_url,
        imageUrls[hash]
      );
      if (src) media.push({ type: "image", src, alt: creative.name || ad.name || "Ad creative" });
    }
  }

  const callToAction = story.call_to_action?.type || creative.call_to_action_type || null;
  const facebookPostUrl = safeUrl(ad.preview_shareable_link);
  const isCarousel = children.length > 1 || postChildren.length > 1 || postAttachments.length > 1;
  const creativeFormat = isCarousel ? "Carousel"
    : videoId || postVideos.length ? "Video"
      : Object.keys(assetFeedSpec).length ? "Dynamic creative"
        : media.length ? "Image"
          : "Unavailable";
  const primaryAttachment = postAttachments[0] || {};

  return {
    hasPartialData: Array.isArray(unavailableOptional) && unavailableOptional.length > 0,
    ad: {
      id: ad.id || null,
      name: ad.name || null,
      status: ad.effective_status || ad.status || null,
      createdAt: ad.created_time || null,
      updatedAt: ad.updated_time || null,
      adSetName: ad.adset?.name || null,
      campaignName: ad.adset?.campaign?.name || ad.campaign?.name || null,
    },
    creative: {
      id: creative.id || null,
      format: creativeFormat,
      primaryText: story.message || story.caption || instagramMedia?.caption || creative.body || null,
      headline: story.name || story.title || primaryAttachment.title || creative.title || null,
      description: story.description || primaryAttachment.description || creative.link_description || null,
      callToAction: humanize(callToAction),
      destinationUrl: safeUrl(
        story.call_to_action?.value?.link || story.link || primaryAttachment.url || creative.object_url || creative.link_url
      ),
      pageName: page?.name || null,
      pagePicture: firstUrl(page?.picture?.data?.url),
      instagramUsername: instagram?.username || instagram?.name || null,
      instagramPicture: firstUrl(instagram?.profile_picture_url),
      instagramPostUrl: safeUrl(creative.instagram_permalink_url || instagramMedia?.permalink),
      facebookPostUrl,
      media,
    },
  };
}
