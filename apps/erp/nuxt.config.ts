import { appLayer } from '../../config/app-layer';

export default defineNuxtConfig(appLayer(import.meta.url));
