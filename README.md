# Xưởng Muôn Hình Muôn Vẻ

Xưởng thử hiệu ứng cho ảnh và video, chạy hoàn toàn trong trình duyệt: tệp của bạn không rời khỏi máy.

**Hiệu ứng**

- **Dot Matrix:** Printed Dots, Rough Halftone, Character Mosaic, LED Matrix
- **Ink:** Line Screen — Rough Ink
- **Distortion & Motion:** Refraction & Displacement (Prism Grid, Vertical Slice, Fluted Glass, Textured Glass gồm cả Mirror Tiles, Wired Glass, Rolled Glass), Scanline Glitch, Disintegration (Dust, Glyphs, Melt, Entropy)
- **Brick:** Brick Mosaic
- **Vision:** Thermal Vision (bản đồ nhiệt, hạt cảm biến, khung nhận diện tự động), Frosted Silhouette (bóng người sau kính mờ, tự tô vùng rõ bằng cọ)
- **Bitmap** (nhóm Dot Matrix): điểm ảnh dither Bayer / Floyd–Steinberg / Atkinson, bảng màu tự chỉnh 2–8 màu, khe giữa điểm, glow
- **Datamosh** (nhóm Distortion & Motion): Fragment Tear, Slip, Melt, Macroblock; chỉnh màu (duotone, hue, saturation, RGB split), grain/noise/dust
- **Shatter** (nhóm Distortion & Motion): ảnh vỡ như kính (mảnh vỡ, mảnh vụn, viền sáng, tách lăng kính), vệt cầu vồng, nền kim loại lỏng, ô vỡ khối, khung và chữ HUD, scanline, tint/duotone, grain
- **Pixel Collage** (nhóm Dot Matrix): ô pixel nhiều cỡ trộn nhau, tự tìm chủ thể, pixel cả ảnh / chỉ người / chỉ nền, cọ tô chọn vùng pixel, vùng giữ ảnh, vùng ô nhỏ và ô to
- **Liquid Paint** (nhóm Distortion & Motion): ảnh chảy thành sơn dầu gợn sóng, vân cẩm thạch hai màu, bề mặt bóng ướt, tự giữ mắt/môi rõ và có cọ chỉnh tay
- **Pixel Stretch, VHS** (nhóm Distortion & Motion), **Photocopy** (nhóm Ink), **Symbol Grid** (nhóm Dot Matrix): mỗi hiệu ứng 6 preset, 9 chế độ blend với ảnh gốc, glow, màu, grain, chuyển động lặp liền mạch
- **Motion FX** (ở Grain Field, Refraction, Scanline Glitch, Disintegration, Line Screen): Signal Tear (dải ngang kéo giãn theo đợt), Digital Rain (mưa vệt chéo, điểm ảnh nhấp nháy), Two-Color Finish
- **Grain:** Grain Field (Fine Stipple, Noise Dither, Grainy Bloom, Point Cloud, Dust Field, Analog High-Gain Fine, Signal Lines, Ghost Light), kết hợp được với Refraction và Scanline Glitch

**Công cụ chung:** Canvas (đổi kích thước khung), Clear Window (mặt nạ cửa sổ cho mọi hiệu ứng), chuyển động cho ảnh tĩnh, xuất PNG, MP4/H.264 (hoặc WebM nếu trình duyệt không hỗ trợ MP4).

## Dùng ngay

Mở `dist/index.html` bằng Chrome, Edge hoặc Safari. Trang đã gói sẵn mọi thứ; chỉ phông chữ được tải từ Google Fonts.

## Đưa lên GitHub Pages

`docs/index.html` là bản giống hệt `dist/index.html`. Trong repo trên GitHub, vào **Settings → Pages**, chọn **Deploy from a branch**, nhánh `main`, thư mục `/docs`. Sau vài phút trang sẽ có ở `https://<tên-tài-khoản>.github.io/<tên-repo>/`.

## Sửa mã và build lại

Cần Node.js 20 trở lên.

```bash
npm install
```

```bash
npm run build
```

Lệnh build ghi trang mới vào `dist/index.html` và `docs/index.html`.

```bash
npm run dev
```

Lệnh dev chạy bản xem thử ở http://localhost:5210 và build lại mỗi lần tải trang.

## Cấu trúc mã

| Tệp | Vai trò |
| --- | --- |
| `src/app.jsx` | Giao diện chính |
| `src/render.js` | Điểm vào chung của mọi hiệu ứng, ghép Clear Window |
| `src/engine.js` | Bốn hiệu ứng Dot Matrix |
| `src/lines.js` | Line Screen |
| `src/refract.js`, `src/glass.js`, `src/glassPanel.jsx` | Refraction & Displacement, Textured Glass |
| `src/fracture.js`, `src/motion.js` | Scanline Glitch, Disintegration, Melt, Entropy |
| `src/brick.js`, `src/brickPanel.jsx` | Brick Mosaic |
| `src/grain.js`, `src/grainPanel.jsx` | Grain Field: hạt analog và tái dựng bằng hạt |
| `src/thermal.js`, `src/thermalPanel.jsx` | Thermal Vision |
| `src/frost.js`, `src/frostPanel.jsx` | Frosted Silhouette: frosted glass with painted sharp areas |
| `src/bitmap.js`, `src/bitmapPanel.jsx` | Bitmap: dithered pixel grid with editable palette and glow |
| `src/datamosh.js`, `src/datamoshPanel.jsx` | Datamosh: fragment tear, slip, melt, macroblock, with colour and grain |
| `src/stretch.js`, `src/vhs.js`, `src/copier.js`, `src/symbols.js` | Pixel Stretch, VHS, Photocopy, Symbol Grid |
| `src/liquid.js` | Liquid Paint |
| `src/collage.js`, `src/subject.js` | Pixel Collage; finding the subject from its outline |
| `src/finish.js`, `src/fxPanel.jsx` | Shared blend, glow, colour and grain; the panel for those four |
| `src/shatter.js`, `src/shatterPanel.jsx` | Shatter: glass shards, rainbow streaks, liquid-chrome background, HUD frames |
| `src/motionfx.js`, `src/mfxPanel.jsx` | Motion FX (Signal Tear, Digital Rain) for Grain, Distortion and Ink |
| `src/masks.js`, `src/windowPanel.jsx` | Clear Window |
| `src/canvas.js` | Kích thước khung |
| `src/exporter.js` | Xuất video |
| `src/demo.js` | Ba ảnh demo vẽ bằng code |

---

**English:** A browser workspace for image and video effects. Open `dist/index.html` to use it, or serve `docs/` with GitHub Pages. Run `npm install`, then `npm run build` to rebuild after editing `src/`.
