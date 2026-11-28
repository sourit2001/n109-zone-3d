# N109 Zone 3D Nocturnal Cityscape Showcase

Interactive 3D cartographic architectural diorama and nocturnal metropolis showcase of the **N109 Zone**, built with **Three.js**, **TypeScript**, and **Vite**.

## Features

- **1:1 Cartographic Alignment**: Aligned with [n109_city_map.html](./n109_city_map.html) (`1800 × 1200`), recreating West Harbor piers, Charon Canal, bridges, topographic north hills, Linkon Expressway viaducts, Umerta Street, and Solon Central Roundabout.
- **17 Named Landmarks & 6 Interior Cutaways**: Solon Hotel, Grand Center, N109 Neo-Classical Concert Hall, Elysium Club, Odd Workshop, Kris Antiques, Onychinus Base, Boss's Parlor, Charon West/East, Charon Arena, Gaia Research Center, and more, complete with rotatable 3D interior cutaways.
- **Photorealistic Facades & 3D Interior Parallax**: Orthographic architectural elevation sheets (`public/textures/*.png`) paired with offscreen Canvas-derived PBR maps (`emissiveMap`, `roughnessMap`, `normalMap`) and a Ray-Box interior mapping shader with restrained midnight lighting (`src/graphics/PhotoFacadeMaterials.ts`).
- **Wet Rain Puddles & Nocturnal Atmosphere**: World-space continuous rain puddles and live concentric raindrop ripples (`src/graphics/WetRainGroundMaterial.ts`), instanced traffic with headlight pools, cantilevered signal arms, steaming manholes, GPU-driven night rain streaks, and cinematic film color grading (`src/graphics/CinematicGradePass.ts`).

## Getting Started

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173/` in your browser.

## Production Build

```bash
npm run build
```
