# Website Wording Fix Report

**Date:** 12 December 2026

## Summary

The live website copy contradicted approved outreach, brochure, and Reel wording in three areas:

1. Payment copy incorrectly offered a one-or-two-year balance period instead of a two-year-only balance period.
2. Several pages described the building or units as requiring finishing, instead of stating that the building is already fully finished to the highest standard.
3. The suspended Instagram account was still linked or displayed in the header, mobile navigation, footer, metadata, and README copy.

These inconsistencies were corrected only on the requested website copy surfaces.

## Matches Found Before the Fix

The initial combined repository search found 29 relevant matches across code and public copy. Facebook URLs and handles were excluded because they remain valid and were not to be removed.

| File | Line | Old text |
|---|---:|---|
| `src/content/project.ts` | 51 | `الأدوار غير مقسمة وجاهزة للتشطيب حسب هوية كل نشاط.` |
| `src/content/project.ts` | 128 | `مقدم 50٪ والباقي على سنة أو سنتين، والسعر عند المعاينة والتفاوض` |
| `src/content/project.ts` | 129 | `50% down payment, balance over 1 or 2 years, price upon inspection` |
| `src/components/unit-detail.tsx` | 58 | `مقدم 50٪ والباقي على سنة أو سنتين` |
| `src/components/brand-slider.tsx` | 48 | `مقدم 50٪ والباقي على سنة أو سنتين، والسعر عند المعاينة والتفاوض` |
| `src/components/brand-slider.tsx` | 49 | `50% down payment, balance over 1 or 2 years, price on enquiry at viewing` |
| `src/components/unit-catalogue.tsx` | 47 | `الأدوار غير مقسمة وجاهزة للتشطيب` and `مقدم 50٪ والباقي على سنة أو سنتين` |
| `src/components/site-header.tsx` | 52 | `https://www.instagram.com/trinitymall.new.asyut/` |
| `src/components/site-footer.tsx` | 31 | `مقدم 50٪ والباقي على سنة أو سنتين` |
| `src/components/site-footer.tsx` | 70 | `https://www.instagram.com/trinitymall.new.asyut/` |
| `src/components/site-footer.tsx` | 75 | `@trinitymall.new.asyut` |
| `src/components/mobile-nav.tsx` | 109 | `https://www.instagram.com/trinitymall.new.asyut/` |
| `src/app/contact/page.tsx` | 36 | `سنة أو سنتين، والسعر عند المعاينة والتفاوض.` |
| `src/app/layout.tsx` | 16 | `مقدم 50% والباقي على سنة أو سنتين` |
| `src/app/layout.tsx` | 28 | `مقدم 50% والباقي على سنة أو سنتين` |
| `src/app/layout.tsx` | 85 | `https://www.instagram.com/trinitymall.new.asyut` |
| `src/app/corporate-partners/page.tsx` | 50 | `وحدات تجارية جاهزة للتشطيب وفق هوية كل علامة تجارية ونشاطها.` |
| `src/app/corporate-partners/page.tsx` | 58 | `الأدوار غير مقسمة لتنفيذ هوية كل شركة أو براند داخل مساحته بحرية` |
| `src/app/corporate-partners/page.tsx` | 60 | `مقدم 50٪ والباقي على سنة أو سنتين` |
| `src/app/corporate-partners/page.tsx` | 77 | `مقدم 50٪ والباقي على سنة أو سنتين` |
| `src/app/corporate-partners/page.tsx` | 95 | `بمساحات غير مقسمة ... جاهزة لتشطيب هوية شركتك الداخلية` |
| `src/app/corporate-partners/page.tsx` | 125 | `أدوار غير مقسمة جاهزة للتشطيب` |
| `src/app/page.tsx` | 21 | `مقدم 50٪ والباقي على سنة أو سنتين` |
| `src/app/page.tsx` | 22 | `50% down payment, balance over 1 or 2 years` |
| `src/app/page.tsx` | 45 | `مساحات غير مقسمة جاهزة للتشطيب` |
| `src/app/page.tsx` | 55 | `مقدم 50٪ والباقي على سنة أو سنتين` |
| `src/app/page.tsx` | 57 | `أدوار غير مقسمة جاهزة لتشطيب هوية نشاطك` and `مقدم 50٪ والباقي على سنة أو سنتين` in the story and step copy |
| `public/llms.txt` | 14 | `مقدم 50٪ والباقي على سنة أو سنتين` and `balance over 1 or 2 years` |
| `public/brand/README.md` | 17 | `trinity.mall.new.asyut` as an Instagram handle reference |

## Changes Made

| File | New line | New text |
|---|---:|---|
| `src/content/project.ts` | 51, 128-129 | Fully-finished Arabic unit wording; payment terms changed to two years only and English balance wording changed to `balance over two years`. |
| `src/components/unit-detail.tsx` | 58 | Payment term changed to `مقدم 50٪ والباقي على سنتين`. |
| `src/components/brand-slider.tsx` | 48-49 | Arabic and English payment copy changed to two years only. |
| `src/components/unit-catalogue.tsx` | 47 | Fully-finished building wording and `مقدم 50٪ والباقي على سنتين`. |
| `src/components/site-header.tsx` | header social group | Removed the Instagram icon, link, label, and import. |
| `src/components/site-footer.tsx` | footer social list | Removed the Instagram link and handle while retaining Facebook, WhatsApp, email, phone, website, and map contacts. |
| `src/components/mobile-nav.tsx` | mobile social list | Removed the Instagram icon, link, label, and import. |
| `src/app/contact/page.tsx` | 36 | Payment term changed to `مقدم 50٪ والباقي على سنتين`. |
| `src/app/layout.tsx` | 16, 28, 83-86 | Updated Arabic payment metadata to two years only; removed Instagram from JSON-LD `sameAs`. |
| `src/app/corporate-partners/page.tsx` | 50, 57-60, 77, 95-96, 125 | Updated all payment lines and replaced non-partitioned/ready-for-finishing wording with fully-finished building wording. |
| `src/app/page.tsx` | 21-22, 45, 55, 57 | Updated all four homepage payment occurrences and replaced finishing/undivided wording with fully-finished copy; English copy was also changed to two years only. |
| `public/llms.txt` | 11-15 | Updated readiness and payment wording to fully-finished and two-years-only copy. |
| `public/brand/README.md` | 17 | Removed the suspended Instagram handle reference. |
| `public/Trinity-Mall-Brand Arabic/README.md` | 37 | Removed the additional Instagram handle while retaining the Facebook handle. |

No prices, phone numbers, padel/kids-area wording, or other contact details were changed.

## Before/After Search Counts

- Wrong payment phrases, ready-for-finishing phrases, and Instagram handle/link search: **29 matches before / 0 matches after**.
- Exact suspended Instagram check (`trinitymall.new.asyut`, `instagram.com`, `FaInstagram`): **5 matches before / 0 matches after**.

The `trinity.mall.new.asyut` Facebook handle remains intentionally present and was not counted as an Instagram match.

## Verification

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run lint -- src` | Pass |
| `npm run lint` (full repo) | Fail — 23 existing errors and 1 warning in `.github/skills/security-audit` CommonJS validation scripts due `@typescript-eslint/no-require-imports` and one unused warning |
| `npm run build` | Pass |
| Addendum post-fix source/public search | Pass — 0 wrong payment, finishing, and suspended Instagram matches |

The correction addendum was rechecked after it was received. Facebook URLs and handles containing `trinity.mall.new.asyut` remain unchanged and are intentionally excluded from Instagram zero-result checks.

The full lint failure is unrelated to the website wording changes and was not repaired because the requested scope prohibited unrelated changes.

## Git and Deployment

- Branch: `master`
- Main fix commit: `b1b3e69`
- Report follow-up commit: `f0a2a90`
- Final report commit: `fe31960`
- Addendum commit: `f37839f`
- Branch: `master`
- Push status: Succeeded — the fix and report commits were pushed to `origin/master`.

## 12 December 2026 Correction Addendum

The Facebook handle `trinity.mall.new.asyut` belongs to the Facebook page and must remain unchanged.

The remaining zero-result rule applies only to suspended Instagram content:

- Remove `trinitymall.new.asyut` (no dot after `trinity`)
- Remove every `instagram.com` link
- Preserve `facebook.com/trinity.mall.new.asyut`

The post-fix search was also expanded to include `من سنة إلى سنتين`, `جاهزة لتشطيب`, and `one or two years`. No matches for these phrases remained in the live website source or public copy.
