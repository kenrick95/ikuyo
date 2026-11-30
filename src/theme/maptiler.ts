import '@maptiler/sdk/webpack-worker';

export const MapStyle = {
  OPENSTREETMAP: process.env.MAPTILER_MAP_STYLE_LIGHT || 'BASIC.LIGHT',
  OPENSTREETMAP_DARK: process.env.MAPTILER_MAP_STYLE_DARK || 'BASIC.DARK',
};
