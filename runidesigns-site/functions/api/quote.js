import {normalizeProfile,validSlug} from "../../shared/runi-profile.mjs";
import {estimate,money,directUrl} from "../../shared/runi-tap.mjs";
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const RATE_LIMIT_MAX_REQUESTS = 5;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const TURNSTILE_ACTION = "quote-request";
const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const memoryRateLimits = new Map();

const ALLOWED_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "pdf",
  "svg",
]);

const ALLOWED_CONTENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/svg+xml",
  "application/pdf",
]);

function jsonResponse(data, status = 200, additionalHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=UTF-8",
      "cache-control": "no-store",
      ...additionalHeaders,
    },
  });
}

function getText(formData, name) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function safeFilename(filename) {
  const cleaned = filename
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 120);

  return cleaned || "artwork";
}

function getClientIp(request) {
  const forwardedFor = request.headers.get("x-forwarded-for");

  return (
    request.headers.get("cf-connecting-ip") ||
    forwardedFor?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}

async function hashValue(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function checkMemoryRateLimit(key, now) {
  const current = memoryRateLimits.get(key);

  if (!current || current.resetAt <= now) {
    memoryRateLimits.set(key, {
      count: 1,
      resetAt: now + RATE_LIMIT_WINDOW_MS,
    });

    return { allowed: true };
  }

  if (current.count >= RATE_LIMIT_MAX_REQUESTS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((current.resetAt - now) / 1000),
      ),
    };
  }

  current.count += 1;
  return { allowed: true };
}

async function checkRateLimit(env, clientIp) {
  const now = Date.now();
  const keyHash = await hashValue(clientIp);
  const memoryKey = `quote:${keyHash}`;

  if (!env.QUOTE_UPLOADS?.get || !env.QUOTE_UPLOADS?.put) {
    return checkMemoryRateLimit(memoryKey, now);
  }

  const storageKey = `_spam-protection/quote-rate-limits/${keyHash}.json`;

  try {
    const stored = await env.QUOTE_UPLOADS.get(storageKey);
    let record = stored ? await stored.json() : null;

    if (
      !record ||
      typeof record.count !== "number" ||
      typeof record.resetAt !== "number" ||
      record.resetAt <= now
    ) {
      record = {
        count: 0,
        resetAt: now + RATE_LIMIT_WINDOW_MS,
      };
    }

    if (record.count >= RATE_LIMIT_MAX_REQUESTS) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((record.resetAt - now) / 1000),
        ),
      };
    }

    record.count += 1;

    await env.QUOTE_UPLOADS.put(
      storageKey,
      JSON.stringify(record),
      {
        httpMetadata: {
          contentType: "application/json; charset=UTF-8",
        },
      },
    );

    return { allowed: true };
  } catch (error) {
    console.error("Persistent quote rate limiting failed:", error);
    return checkMemoryRateLimit(memoryKey, now);
  }
}

async function verifyTurnstileToken(token, secret, clientIp) {
  const response = await fetch(TURNSTILE_VERIFY_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      secret,
      response: token,
      remoteip: clientIp === "unknown" ? undefined : clientIp,
      idempotency_key: crypto.randomUUID(),
    }),
  });

  if (!response.ok) {
    throw new Error(`Turnstile returned HTTP ${response.status}.`);
  }

  return response.json();
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method !== "POST") {
    return jsonResponse(
      {
        ok: false,
        error: "Method not allowed.",
      },
      405,
    );
  }

  try {
    const contentType = request.headers.get("content-type") || "";

    if (!contentType.includes("multipart/form-data")) {
      return jsonResponse(
        {
          ok: false,
          error: "The form must use multipart/form-data.",
        },
        415,
      );
    }

    const formData = await request.formData();

    const name = getText(formData, "name");
    const email = getText(formData, "email");
    const phone = getText(formData, "phone");
    const product = getText(formData, "product");
    const quantity = getText(formData, "quantity");
    const deadline = getText(formData, "deadline");
    let message = getText(formData, "message");
    const website = getText(formData, "website");
    const turnstileToken = getText(
      formData,
      "cf-turnstile-response",
    );

    if (website) {
      return jsonResponse({
        ok: true,
        message: "Your quote request was received.",
      });
    }

    const clientIp = getClientIp(request);
    const rateLimit = await checkRateLimit(env, clientIp);

    if (!rateLimit.allowed) {
      return jsonResponse(
        {
          ok: false,
          error:
            "Too many quote requests were submitted. Please wait a few minutes and try again.",
        },
        429,
        {
          "retry-after": String(rateLimit.retryAfterSeconds),
        },
      );
    }

    if (env.TURNSTILE_SECRET_KEY) {
      if (!turnstileToken) {
        return jsonResponse(
          {
            ok: false,
            error: "Please complete the human verification and try again.",
          },
          400,
        );
      }

      let turnstileResult;

      try {
        turnstileResult = await verifyTurnstileToken(
          turnstileToken,
          env.TURNSTILE_SECRET_KEY,
          clientIp,
        );
      } catch (error) {
        console.error("Turnstile verification failed:", error);

        return jsonResponse(
          {
            ok: false,
            error:
              "Human verification is temporarily unavailable. Please try again in a moment.",
          },
          503,
        );
      }

      if (
        !turnstileResult.success ||
        turnstileResult.action !== TURNSTILE_ACTION ||
        turnstileResult.hostname !== new URL(request.url).hostname
      ) {
        console.warn("Turnstile rejected a quote request:", {
          action: turnstileResult.action,
          errorCodes: turnstileResult["error-codes"],
        });

        return jsonResponse(
          {
            ok: false,
            error: "Human verification failed. Please try again.",
          },
          400,
        );
      }
    } else {
      return jsonResponse({ok:false,error:"Human verification is temporarily unavailable."},503);
    }

    if (!name || !email || !product || !message) {
      return jsonResponse(
        {
          ok: false,
          error:
            "Name, email, product, and project details are required.",
        },
        400,
      );
    }

    const emailLooksValid =
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    if (!emailLooksValid) {
      return jsonResponse(
        {
          ok: false,
          error: "Please enter a valid email address.",
        },
        400,
      );
    }

    if(!env.QUOTE_UPLOADS?.put)return jsonResponse({ok:false,error:"Quote storage is temporarily unavailable."},503);
    const quoteId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const dateFolder = createdAt.slice(0, 10);

    // Card images are private quote assets, generated from the visible card canvases.
    const isStudioCard = getText(formData,"studio_card")==="1";
    let tapOrder=null, digitalProfile=null, profileSlug=null, profileImage=null, engraving=null;
    if(isStudioCard){
      const frontMode=getText(formData,"front_mode"),backLogo=getText(formData,"back_logo");
      if(!["name","logo"].includes(frontMode)||!["0","1"].includes(backLogo))return jsonResponse({ok:false,error:"Choose the front and back engraving options."},400);
      if(product!=="Runi Tap Digital Card")return jsonResponse({ok:false,error:"Invalid card product."},400);
      if(getText(formData,"design_reviewed")!=="1")return jsonResponse({ok:false,error:"Please review and confirm your card design."},400);
      if(!phone)return jsonResponse({ok:false,error:"Please enter your phone number."},400);
      const frontName=frontMode==="name"?getText(formData,"front_name"):null;
      if(frontMode==="name"&&(!frontName||frontName.length>35))return jsonResponse({ok:false,error:"Enter the name to engrave on the front (up to 35 characters)."},400);
      const backLayout=getText(formData,"back_layout"),backDivider=getText(formData,"back_divider"),backIcons=getText(formData,"back_icons"),backScale=Number(getText(formData,"back_scale"));
      if(!["signature","executive","modern"].includes(backLayout)||!["0","1"].includes(backDivider)||!["0","1"].includes(backIcons)||!Number.isInteger(backScale)||backScale<60||backScale>200||backScale%5!==0||backLayout==="signature"&&backIcons==="1")return jsonResponse({ok:false,error:"Choose valid back design settings."},400);
      const frontNameSize=frontMode==="name"?Number(getText(formData,"front_name_size")):null;
      const frontNameRenderedSize=frontMode==="name"?Number(getText(formData,"front_name_rendered_size")):null;
      const frontFont=frontMode==="name"?getText(formData,"front_font"):null;
      if(frontMode==="name"&&(!Number.isInteger(frontNameSize)||frontNameSize<50||frontNameSize>200||frontNameSize%5!==0||!Number.isFinite(frontNameRenderedSize)||frontNameRenderedSize<12||frontNameRenderedSize>38*frontNameSize/100+.01||!["arial","helvetica","trebuchet","georgia","times","italic","courier"].includes(frontFont)))return jsonResponse({ok:false,error:"Choose valid front name size and font settings."},400);
      engraving={frontMode,frontName,frontNameSize,frontNameRenderedSize,frontFont,backLogo:backLogo==="1",backLayout,backDivider:backDivider==="1",backIcons:backIcons==="1",backScale,reviewed:true};
      if(frontMode==="logo"||engraving.backLogo){
        const original=formData.get("artwork");
        if(!(original instanceof File)||!original.size)return jsonResponse({ok:false,error:"Please upload your logo before submitting your request."},400);
        if(original.size>MAX_FILE_SIZE)return jsonResponse({ok:false,error:"Artwork must be 10 MB or smaller."},413);
        const extension=original.name.split(".").pop()?.toLowerCase()||"";
        const types={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",svg:"image/svg+xml"};
        if(!Object.hasOwn(types,extension)||(original.type&&original.type!==types[extension]))return jsonResponse({ok:false,error:"Choose a PNG, JPG or SVG file up to 10 MB."},400);
      }
      const tier=getText(formData,"card_tier"),cycle=getText(formData,"membership_cycle"),qty=Number(quantity);
      let pricing;
      try{pricing=estimate(tier,qty,cycle);}catch(error){return jsonResponse({ok:false,error:error.message},400);}
      const destination=tier==="direct"?directUrl(getText(formData,"direct_url")):null;
      if(tier==="direct"&&(!destination||getText(formData,"destination_confirmed")!=="1"))return jsonResponse({ok:false,error:"Confirm the permanent destination URL."},400);
      if(tier==="connect"&&getText(formData,"membership_acknowledged")!=="1")return jsonResponse({ok:false,error:"Confirm the recurring membership requirement."},400);
      if(tier==="connect"){
        profileSlug=getText(formData,"profile_slug");
        if(!validSlug(profileSlug)||getText(formData,"profile_confirmed")!=="1")return jsonResponse({ok:false,error:"Confirm your permanent profile address."},400);
        if(!env.RUNI_DB)return jsonResponse({ok:false,error:"Profile reservations are not enabled yet."},503);
        try{const raw=getText(formData,"digital_profile");if(raw.length>40000)throw Error("Profile is too large.");digitalProfile=normalizeProfile(JSON.parse(raw));}catch(error){return jsonResponse({ok:false,error:error.message||"Invalid digital profile."},400);}
        const exists=await env.RUNI_DB.prepare("SELECT slug FROM tap_addresses WHERE slug=?").bind(profileSlug).first();
        if(exists)return jsonResponse({ok:false,error:"This permanent profile address is unavailable."},409);
        const image=formData.get("profile_image");
        if(image instanceof File&&image.size){
          const h=new Uint8Array(await image.slice(0,24).arrayBuffer());const v=new DataView(h.buffer);
          if(image.type!=="image/png"||image.size>3*1024*1024||h.length!==24||h[0]!==137||h[1]!==80||h[2]!==78||h[3]!==71||h[4]!==13||h[5]!==10||h[6]!==26||h[7]!==10||v.getUint32(12)!==0x49484452||v.getUint32(16)<1||v.getUint32(20)<1||v.getUint32(16)>800||v.getUint32(20)>800)return jsonResponse({ok:false,error:"Invalid profile image."},400);
          profileImage=image;
        }
      }
      tapOrder={tier,quantity:qty,pricingCents:pricing,membershipCycle:tier==="connect"?cycle:null,destination,destinationConfirmed:tier==="direct",membershipAcknowledged:tier==="connect",status:"quote-only"};
      message+="\n\nCard tier: "+tier+"\nPhysical cards: "+money(pricing.physical)+"\nInitial membership: "+money(pricing.membership)+"\nEstimated total: "+money(pricing.total)+" (before taxes and shipping)";
      if(destination)message+="\nApproved destination for review: "+destination;
      if(tier==="connect")message+="\nBilling preference: "+cycle+"; renewal "+money(pricing.renewal)+". Permanent profile address: "+profileSlug+". No billing activated.";
    }
    const previewFiles = [];
    for (const side of ["front","back"]) {
      const file = formData.get("preview_"+side);
      if (!(file instanceof File) || !file.size) {
        if (isStudioCard) return jsonResponse({ok:false,error:"Both card preview images are required."},400);
        continue;
      }
      if (product!=="Runi Tap Digital Card" || file.type!=="image/png" || file.size>3*1024*1024 || file.size<33) {
        return jsonResponse({ok:false,error:"Invalid card preview image."},400);
      }
      const header = new Uint8Array(await file.slice(0,24).arrayBuffer());
      const view = new DataView(header.buffer);
      if (header[0]!==137 || header[1]!==80 || header[2]!==78 || header[3]!==71 || header[4]!==13 || header[5]!==10 || header[6]!==26 || header[7]!==10 || view.getUint32(8)!==13 || view.getUint32(12)!==0x49484452 || view.getUint32(16)!==1200 || view.getUint32(20)!==750) {
        return jsonResponse({ok:false,error:"Invalid card preview dimensions or format."},400);
      }
      previewFiles.push({side,file});
    }
    let artworkDetails = null;
    const artwork = formData.get("artwork");

    if (artwork instanceof File && artwork.size > 0) {
      if (artwork.size > MAX_FILE_SIZE) {
        return jsonResponse(
          {
            ok: false,
            error: "Artwork must be 10 MB or smaller.",
          },
          413,
        );
      }

      const extension =
        artwork.name.split(".").pop()?.toLowerCase() || "";

      const validExtension =
        ALLOWED_EXTENSIONS.has(extension);

      const validContentType =
        !artwork.type ||
        ALLOWED_CONTENT_TYPES.has(artwork.type);

      if (!validExtension || !validContentType) {
        return jsonResponse(
          {
            ok: false,
            error:
              "Artwork must be a JPG, PNG, PDF, or SVG file.",
          },
          400,
        );
      }

      const artworkKey =
        `quotes/${dateFolder}/${quoteId}/` +
        safeFilename(artwork.name);

      await env.QUOTE_UPLOADS.put(
        artworkKey,
        artwork.stream(),
        {
          httpMetadata: {
            contentType:
              artwork.type || "application/octet-stream",
          },
          customMetadata: {
            quoteId,
            originalName: artwork.name,
          },
        },
      );

      artworkDetails = {
        key: artworkKey,
        originalName: artwork.name,
        contentType:
          artwork.type || "application/octet-stream",
        size: artwork.size,
      };
    }

    const previews = {};
    for (const {side,file} of previewFiles) {
      const key = `quotes/${dateFolder}/${quoteId}/previews/card-${side}.png`;
      await env.QUOTE_UPLOADS.put(key,file.stream(),{
        httpMetadata:{contentType:"image/png"},
        customMetadata:{quoteId,side,originalName:"card-"+side+".png"},
      });
      previews[side]={key,originalName:"card-"+side+".png",contentType:"image/png",size:file.size,width:1200,height:750};
    }
    if (previewFiles.length) {
      message += "\n\nPrivate saved design previews (Cloudflare R2 quote storage):\n" +
        Object.entries(previews).map(([side,asset])=>side+": "+asset.key).join("\n");
    }
    let profileImageKey=null;
    if(profileImage){profileImageKey="quotes/"+dateFolder+"/"+quoteId+"/previews/profile.png";await env.QUOTE_UPLOADS.put(profileImageKey,profileImage.stream(),{httpMetadata:{contentType:"image/png"}});}
    const quoteRecord = {
      quoteId,
      createdAt,
      status: "new",
      name,
      email,
      phone,
      product,
      quantity,
      deadline,
      message,
      artwork: artworkDetails,
      ...(tapOrder ? {tapOrder} : {}),
      ...(engraving ? {engraving} : {}),
      ...(digitalProfile ? {profileSlug,digitalProfile,profileImageKey} : {}),
      ...(previewFiles.length ? {previews} : {}),
    };

    const recordKey =
      `quotes/${dateFolder}/${quoteId}/request.json`;

    await env.QUOTE_UPLOADS.put(
      recordKey,
      JSON.stringify(quoteRecord, null, 2),
      {
        httpMetadata: {
          contentType:
            "application/json; charset=UTF-8",
        },
        customMetadata: {
          quoteId,
          status: "new",
        },
      },
    );
    if(digitalProfile){
      try{
        await env.RUNI_DB.batch([
          env.RUNI_DB.prepare("INSERT INTO tap_addresses(slug,quote_id,owner_email,reserved_at) VALUES(?,?,?,?)").bind(profileSlug,quoteId,email.toLowerCase(),createdAt),
          env.RUNI_DB.prepare("INSERT INTO tap_profiles(slug,content_json,image_key,created_at,updated_at,cycle,grace_visible,showcase_id) VALUES(?,?,?,?,?,?,COALESCE((SELECT CAST(value AS INTEGER) FROM tap_settings WHERE key='grace_visible'),0),?)").bind(profileSlug,JSON.stringify(digitalProfile),profileImageKey,createdAt,createdAt,tapOrder.membershipCycle,crypto.randomUUID().replace(/-/g,"")),
          env.RUNI_DB.prepare("INSERT INTO tap_orders(id,slug,owner_email,quote_key,created_at,amount_cents,quantity,updated_at,tier,membership_cycle,destination) VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind(quoteId,profileSlug,email.toLowerCase(),recordKey,createdAt,tapOrder.pricingCents.total,tapOrder.quantity,createdAt,"connect",tapOrder.membershipCycle,"https://runidesigns.com/tap/"+profileSlug)
        ]);
      }catch(error){
        // The unique primary key is the final authority, not the earlier availability check.
        const taken=await env.RUNI_DB.prepare("SELECT slug FROM tap_addresses WHERE slug=?").bind(profileSlug).first();
        await env.QUOTE_UPLOADS.delete([recordKey,...Object.values(previews).map(a=>a.key),...(artworkDetails?[artworkDetails.key]:[]),...(profileImageKey?[profileImageKey]:[])]);
        return jsonResponse({ok:false,error:taken?"This permanent profile address is unavailable. Choose another.":"Profile reservation could not be completed."},taken?409:503);
      }
    } else if(tapOrder&&env.RUNI_DB){
      await env.RUNI_DB.prepare("INSERT INTO tap_orders(id,slug,owner_email,quote_key,created_at,amount_cents,quantity,updated_at,tier,destination) VALUES(?,NULL,?,?,?,?,?,?,?,?)").bind(quoteId,email.toLowerCase(),recordKey,createdAt,tapOrder.pricingCents.total,tapOrder.quantity,createdAt,tapOrder.tier,tapOrder.destination).run();
    }
let notificationSent = false;

try {
  const notificationResponse =
    await env.QUOTE_NOTIFIER.fetch(
      "https://runi-quote-notifier.internal/notify",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify(quoteRecord),
      },
    );

  notificationSent = notificationResponse.ok;

  if (!notificationResponse.ok) {
    console.error(
      "Quote email notification failed:",
      await notificationResponse.text(),
    );
  }
} catch (notificationError) {
  console.error(
    "Quote email notification failed:",
    notificationError,
  );
}
    return jsonResponse(
      {
        ok: true,
        quoteId,
        notificationSent,
        message:
          "Thanks! Your quote request was received. We’ll follow up soon.",
      },
      201,
    );
  } catch (error) {
    console.error("Quote submission failed:", error);

    return jsonResponse(
      {
        ok: false,
        error:
          "We could not submit your request. Please try again in a moment.",
      },
      500,
    );
  }
}
