import { versioned } from 'virtual:public-versions/globe'

/** The baked globe files (scripts/bake-globe.mjs), with a content hash so they can be cached for a year. */
export const EARTH_URL = versioned('/globe/earth.webp')
export const IDS_URL = versioned('/globe/countries.bin')
