"use client";

// A small live picture of the home page's hero (Landing page → Hero and
// Advertisement tabs). It follows the form as you type, before saving.
// Sizes are in cqw (1% of the preview's width) so it scales like the real page.
import React from "react";
import { Box, Typography } from "@mui/material";
import LazyScene from "@/components/landing/LazyScene";
import { SCENE_CSS, SceneDefs } from "@/components/landing/scene-kit";
import { RichText } from "@/components/home/parts";
import { renderTemplate, type SiteSettings } from "@/lib/shared/settings";

const pill = { borderRadius: "0.9cqw", px: "1.8cqw", py: "0.9cqw", fontSize: "1.25cqw", fontWeight: 700, whiteSpace: "nowrap" } as const;

export default function HeroPreview({ settings }: { settings: SiteSettings }) {
  const { home, registration } = settings;
  const t = (text: string) => renderTemplate(text, settings);
  const photo = home.heroStyle === "photos" ? home.slides.find(s => s.src)?.src : undefined;
  const showAd = home.heroAdOn && Boolean(home.heroAdImage);

  return (
    <Box sx={{ mb: 3 }}>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.75, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase" }}>
        Preview
      </Typography>
      <Box aria-label="Preview of the hero" sx={{ position: "relative", containerType: "inline-size", aspectRatio: "16 / 9", borderRadius: 3, overflow: "hidden", bgcolor: "#0B1A14", border: 1, borderColor: "divider", userSelect: "none" }}>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <Box sx={{ position: "absolute", inset: 0 }}>
            {/* The scenes draw with shared styles and gradients that the home page normally supplies. */}
            <style>{SCENE_CSS}</style>
            <SceneDefs />
            <LazyScene index={1} paused />
          </Box>
        )}
        <Box sx={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse 72% 70% at 0% 100%, rgba(8,20,16,.85) 0%, rgba(8,20,16,.5) 45%, rgba(8,20,16,0) 100%)" }} />

        {showAd && (
          <Box
            sx={{
              position: "absolute",
              top: "9%",
              right: "5%",
              width: "38%",
              aspectRatio: "4 / 3",
              ...(home.heroAdEffect === "blink" && { "& img": { animation: "pns-prev-blink 1.4s ease-in-out infinite" } }),
              ...(home.heroAdEffect === "flash" && { "& img": { animation: "pns-prev-flash 1.4s ease-in-out infinite" } }),
              "@keyframes pns-prev-blink": { "0%, 100%": { opacity: 1 }, "50%": { opacity: 0.35 } },
              "@keyframes pns-prev-flash": {
                "0%, 100%": { transform: "scale(1)", filter: "drop-shadow(0 3px 8px rgba(0,0,0,.25))" },
                "50%": { transform: "scale(1.045)", filter: "drop-shadow(0 0 10px rgba(255,214,102,.95)) brightness(1.08)" },
              },
              "@media (prefers-reduced-motion: reduce)": { "& img": { animation: "none !important" } },
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={home.heroAdImage} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", objectPosition: "top center" }} />
          </Box>
        )}

        <Box sx={{ position: "absolute", left: "6%", bottom: "12%", maxWidth: "46%", color: "#fff" }}>
          <Typography component="div" sx={{ fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.08, fontSize: "4cqw", textShadow: "0 2px 12px rgba(0,0,0,.35)" }}>
            <RichText text={t(home.heroTitle)} lastWord />
          </Typography>
          {home.heroSubtitle && <Typography sx={{ mt: "1cqw", fontSize: "1.4cqw", lineHeight: 1.5, opacity: 0.95, whiteSpace: "pre-line" }}>{t(home.heroSubtitle)}</Typography>}
          <Box sx={{ display: "flex", gap: "1cqw", mt: "2cqw" }}>
            {registration.open && <Box sx={{ ...pill, bgcolor: "#F4A62A", color: "#2B1A00" }}>{t(home.heroPrimaryLabel) || "Become a member"}</Box>}
            <Box sx={{ ...pill, border: "1px solid rgba(255,255,255,.55)" }}>{t(home.heroSecondaryLabel) || "Member login"}</Box>
          </Box>
        </Box>

        {home.heroAdImage && !home.heroAdOn && (
          <Box sx={{ position: "absolute", top: "5%", right: "4%", bgcolor: "rgba(0,0,0,.6)", color: "#fff", borderRadius: 99, px: 1.5, py: 0.5, fontSize: 12, fontWeight: 700 }}>Advertisement is off</Box>
        )}
      </Box>
    </Box>
  );
}
