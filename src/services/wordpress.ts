// Servicio de Integración con WordPress REST API para Noticias

export interface WPNewsItem {
  id: number | string;
  title: string;
  subtitle: string;
  content: string;
  header_image: string;
  slug: string;
  author: string;
  category: 'VIDEOJUEGOS' | 'ANIME';
  categorySlug: 'videojuegos' | 'animes';
  published_at: string;
}

// Función para determinar el endpoint correcto según sea WordPress.com o self-hosted
function getWordPressApiBase(): string {
  const configured = import.meta.env.VITE_WORDPRESS_URL || 'https://webtokkoo.wordpress.com';
  const cleanUrl = configured.replace(/\/$/, '').trim();
  
  // Si es un subdominio de wordpress.com (ej: https://webtokkoo.wordpress.com)
  if (cleanUrl.includes('.wordpress.com')) {
    const siteDomain = cleanUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    return `https://public-api.wordpress.com/wp/v2/sites/${siteDomain}`;
  }
  
  // Si es un dominio personalizado con WordPress instalado
  return `${cleanUrl}/wp-json/wp/v2`;
}

// Helper para decodificar entidades HTML comunes en títulos de WordPress
function decodeHtmlEntities(text: string): string {
  if (!text) return '';
  const entities: Record<string, string> = {
    '&#8211;': '–',
    '&#8212;': '—',
    '&#8216;': "'",
    '&#8217;': "'",
    '&#8220;': '"',
    '&#8221;': '"',
    '&#038;': '&',
    '&amp;': '&',
    '&quot;': '"',
    '&#039;': "'",
    '&lt;': '<',
    '&gt;': '>',
    '&nbsp;': ' ',
    '&#8230;': '...',
  };
  return text.replace(/&#\d+;|&[a-z]+;/gi, match => entities[match] || match);
}

// Helper para limpiar tags HTML de extractos
function stripHtml(html: string): string {
  if (!html) return '';
  return html.replace(/<[^>]*>?/gm, '').trim();
}

function cleanWordPressExcerpt(rawExcerpt: string): string {
  if (!rawExcerpt) return '';
  const plain = decodeHtmlEntities(stripHtml(rawExcerpt));
  return plain
    .replace(/\[&hellip;\]|&hellip;|\[\.\.\.\]|\.\.\./gi, '')
    .replace(/^["“'\s]+|["”'\s]+$/g, '')
    .trim();
}

// Parser de un post de WordPress con _embed a la interfaz de EvilTokkii
export function transformWordPressPost(post: any): WPNewsItem {
  const rawTitle = post?.title?.rendered || 'Sin Título';
  const decodedTitle = decodeHtmlEntities(rawTitle);

  // 1. Extraer Subtítulo / Bajada (Excerpt limpio)
  const rawExcerpt = post?.excerpt?.rendered || '';
  const cleanExcerpt = cleanWordPressExcerpt(rawExcerpt);

  // 2. Extraer Imagen Destacada
  let featuredImage = '';
  if (post?._embedded?.['wp:featuredmedia']?.[0]) {
    const media = post._embedded['wp:featuredmedia'][0];
    featuredImage = media?.source_url || media?.media_details?.sizes?.large?.source_url || media?.media_details?.sizes?.full?.source_url || '';
  }

  if (!featuredImage && post?.jetpack_featured_media_url) {
    featuredImage = post.jetpack_featured_media_url;
  }

  let finalContent = post?.content?.rendered || '';

  // Fallback: si la noticia no tiene imagen destacada en los metadatos de WordPress,
  // extraer la imagen del desarrollo/cuerpo de la noticia
  if (!featuredImage && finalContent) {
    const origMatch = finalContent.match(/<img[^>]+data-orig-file=["']([^"']+)["']/i);
    const largeMatch = finalContent.match(/<img[^>]+data-large-file=["']([^"']+)["']/i);
    const srcMatch = finalContent.match(/<img[^>]+src=["']([^"']+)["']/i);

    if (origMatch?.[1]) {
      featuredImage = decodeHtmlEntities(origMatch[1]);
    } else if (largeMatch?.[1]) {
      featuredImage = decodeHtmlEntities(largeMatch[1]);
    } else if (srcMatch?.[1]) {
      featuredImage = decodeHtmlEntities(srcMatch[1]);
    }

    // Al promover la imagen del cuerpo a cabecera, la limpiamos del desarrollo para que no aparezca duplicada
    if (featuredImage) {
      finalContent = finalContent
        .replace(/<br\s*\/?>\s*<a\b[^>]*>\s*<img\b[^>]*>\s*<\/a>/gi, '')
        .replace(/<a\b[^>]*>\s*<img\b[^>]*>\s*<\/a>/gi, '')
        .replace(/<figure\b[^>]*>[\s\S]*?<img\b[^>]*>[\s\S]*?<\/figure>/gi, '')
        .replace(/<p>\s*<img\b[^>]*>\s*<\/p>/gi, '')
        .replace(/<img\b[^>]*>/gi, '')
        .replace(/<p>\s*(?:<br\s*\/?>)?\s*<\/p>/gi, '')
        .trim();
    }
  }

  // Asegurar protocolo HTTPS
  if (featuredImage && featuredImage.startsWith('http://')) {
    featuredImage = featuredImage.replace('http://', 'https://');
  }

  // 3. Extraer Autor
  let authorName = 'EvilTokkii';
  if (post?._embedded?.['author']?.[0]?.name) {
    authorName = post._embedded['author'][0].name;
  }

  // 4. Extraer y Normalizar Categoría (Videojuegos vs Anime)
  // PRIORIDAD 1: Categorías oficiales asignadas en WordPress (taxonomy === 'category')
  const allTerms = (post?._embedded?.['wp:term'] || []).flat();
  const categoryTerms = allTerms.filter((term: any) => term?.taxonomy === 'category');
  const postCategoryIds: number[] = Array.isArray(post?.categories) ? post.categories : [];

  // En WordPress de EvilTokkii: 691508 es 'Videojuego', 1122 es 'Anime', 1 es 'Uncategorized'
  const isExplicitVideojuegos = 
    categoryTerms.some((term: any) => {
      const slug = (term?.slug || '').toLowerCase();
      const name = (term?.name || '').toLowerCase();
      return ['videojuego', 'videojuegos', 'gaming', 'games', 'game', 'juegos', 'juego'].includes(slug) ||
             ['videojuego', 'videojuegos', 'gaming', 'games', 'juegos', 'juego'].includes(name) ||
             term?.id === 691508;
    }) || postCategoryIds.includes(691508);

  const isExplicitAnime = 
    categoryTerms.some((term: any) => {
      const slug = (term?.slug || '').toLowerCase();
      const name = (term?.name || '').toLowerCase();
      return ['anime', 'animes', 'manga', 'otaku'].includes(slug) ||
             ['anime', 'animes', 'manga', 'otaku'].includes(name) ||
             term?.id === 1122;
    }) || postCategoryIds.includes(1122);

  let categorySlug: 'videojuegos' | 'animes' = 'videojuegos';
  let categoryLabel: 'VIDEOJUEGOS' | 'ANIME' = 'VIDEOJUEGOS';

  if (isExplicitVideojuegos && !isExplicitAnime) {
    // Si en WordPress fue categorizada como Videojuego, RESPETARLA SIEMPRE (incluso si habla de un anime en el texto)
    categorySlug = 'videojuegos';
    categoryLabel = 'VIDEOJUEGOS';
  } else if (isExplicitAnime && !isExplicitVideojuegos) {
    // Si en WordPress fue categorizada como Anime, respetarla siempre
    categorySlug = 'animes';
    categoryLabel = 'ANIME';
  } else {
    // PRIORIDAD 2: Etiquetas (tags) si la categoría es 'Uncategorized' o ambigua
    const tagTerms = allTerms.filter((term: any) => term?.taxonomy === 'post_tag');
    const isTagAnime = tagTerms.some((term: any) => {
      const slug = (term?.slug || '').toLowerCase();
      const name = (term?.name || '').toLowerCase();
      return ['anime', 'animes', 'manga', 'otaku'].includes(slug) || ['anime', 'animes', 'manga', 'otaku'].includes(name);
    });
    const isTagVideojuegos = tagTerms.some((term: any) => {
      const slug = (term?.slug || '').toLowerCase();
      const name = (term?.name || '').toLowerCase();
      return ['videojuego', 'videojuegos', 'gaming', 'games', 'game'].includes(slug) || ['videojuego', 'videojuegos', 'gaming', 'games'].includes(name);
    });

    if (isTagAnime && !isTagVideojuegos) {
      categorySlug = 'animes';
      categoryLabel = 'ANIME';
    } else if (isTagVideojuegos && !isTagAnime) {
      categorySlug = 'videojuegos';
      categoryLabel = 'VIDEOJUEGOS';
    } else {
      // PRIORIDAD 3: Palabras clave en título y subtítulo (solo para noticias sin categoría definida)
      const textToCheck = `${decodedTitle} ${cleanExcerpt}`.toLowerCase();
      const animeKeywords = ['anime', 'manga', 'crunchyroll', 'episodio', 'capitulo', 'temporada', 'doblaje', 'pelicula anime', 'ova'];
      const gameKeywords = ['videojuego', 'videojuegos', 'nintendo', 'switch', 'playstation', 'ps5', 'xbox', 'game pass', 'steam', 'pc', 'rpg', 'gta', 'valorant', 'remastered', 'gameplay'];
      
      const hasAnimeKeyword = animeKeywords.some(k => textToCheck.includes(k));
      const hasGameKeyword = gameKeywords.some(k => textToCheck.includes(k));

      if (hasAnimeKeyword && !hasGameKeyword) {
        categorySlug = 'animes';
        categoryLabel = 'ANIME';
      } else {
        categorySlug = 'videojuegos';
        categoryLabel = 'VIDEOJUEGOS';
      }
    }
  }

  return {
    id: post.id,
    title: decodedTitle,
    subtitle: cleanExcerpt,
    content: finalContent || post?.content?.rendered || '',
    header_image: featuredImage || `${import.meta.env.VITE_R2_BASE_URL || ''}/logo.png`,
    slug: post.slug || String(post.id),
    author: authorName,
    category: categoryLabel,
    categorySlug: categorySlug,
    published_at: post.date || post.date_gmt || new Date().toISOString()
  };
}

// Caché en memoria y sessionStorage (TTL 5 min) para navegación instantánea
const WP_CACHE_TTL_MS = 5 * 60 * 1000;
const WP_STORAGE_PREFIX = 'tokkii_wp_news_v2_';
const memoryCache = new Map<string, { data: WPNewsItem[]; ts: number }>();
const inFlightRequests = new Map<string, Promise<WPNewsItem[]>>();

function readCache(key: string): WPNewsItem[] | null {
  const now = Date.now();
  const mem = memoryCache.get(key);
  if (mem && now - mem.ts < WP_CACHE_TTL_MS) {
    return mem.data;
  }
  try {
    const raw = sessionStorage.getItem(`${WP_STORAGE_PREFIX}${key}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.data) && now - parsed.ts < WP_CACHE_TTL_MS) {
        memoryCache.set(key, parsed);
        return parsed.data;
      }
    }
  } catch {
    // Ignorar errores de almacenamiento privado
  }
  return null;
}

function writeCache(key: string, data: WPNewsItem[]): void {
  const entry = { data, ts: Date.now() };
  memoryCache.set(key, entry);
  try {
    sessionStorage.setItem(`${WP_STORAGE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignorar si sessionStorage está lleno o bloqueado
  }
}

function findPostInAnyCache(slug: string): WPNewsItem | null {
  const target = slug.toLowerCase();
  for (const entry of memoryCache.values()) {
    const found = entry.data.find((p) => p.slug?.toLowerCase() === target);
    if (found && found.content) return found;
  }
  return null;
}

// Obtener lista de noticias desde WordPress (optimizado con _fields y sin _embed pesado)
export async function getWordPressNews(params?: {
  categorySlug?: 'videojuegos' | 'animes';
  page?: number;
  perPage?: number;
  forceRefresh?: boolean;
}): Promise<WPNewsItem[]> {
  try {
    const page = params?.page || 1;
    const perPage = params?.perPage || 20;
    const cacheKey = `p${page}_n${perPage}`;

    if (!params?.forceRefresh) {
      const cached = readCache(cacheKey);
      if (cached) {
        return params?.categorySlug
          ? cached.filter((item) => item.categorySlug === params.categorySlug)
          : cached;
      }

      // Si ya tenemos una lista más grande en caché para la página 1 (ej: 100 posts), reutilizarla al instante
      if (page === 1) {
        for (const [k, entry] of memoryCache.entries()) {
          if (k.startsWith('p1_n') && Date.now() - entry.ts < WP_CACHE_TTL_MS && entry.data.length >= perPage) {
            const sliced = entry.data.slice(0, perPage);
            return params?.categorySlug
              ? sliced.filter((item) => item.categorySlug === params.categorySlug)
              : sliced;
          }
        }
      }
    }

    let requestPromise = inFlightRequests.get(cacheKey);
    if (!requestPromise) {
      const apiBase = getWordPressApiBase();
      const url = new URL(`${apiBase}/posts`);
      url.searchParams.set('page', String(page));
      url.searchParams.set('per_page', String(perPage));
      url.searchParams.set('orderby', 'date');
      url.searchParams.set('order', 'desc');
      // Solicitar solo los campos necesarios (sin _embed) reduce el tiempo de ~8.5s a <1.5s
      url.searchParams.set(
        '_fields',
        'id,slug,date,title,excerpt,categories,jetpack_featured_media_url,content'
      );

      requestPromise = (async () => {
        const res = await fetch(url.toString(), {
          headers: { Accept: 'application/json' },
        });

        if (!res.ok) {
          console.warn(`[WordPress] Error HTTP ${res.status} al obtener noticias desde ${url.toString()}`);
          return [];
        }

        const posts = await res.json();
        if (!Array.isArray(posts)) return [];

        const transformed = posts.map(transformWordPressPost);
        if (transformed.length > 0) {
          writeCache(cacheKey, transformed);
        }
        return transformed;
      })().finally(() => {
        inFlightRequests.delete(cacheKey);
      });

      inFlightRequests.set(cacheKey, requestPromise);
    }

    const transformed = await requestPromise;

    if (params?.categorySlug) {
      return transformed.filter((item) => item.categorySlug === params.categorySlug);
    }

    return transformed;
  } catch (error) {
    console.error('[WordPress] Error al conectar con la API de noticias:', error);
    return [];
  }
}

// Obtener una noticia específica por su SLUG (instantáneo si ya está en caché)
export async function getWordPressNewsBySlug(slug: string): Promise<WPNewsItem | null> {
  try {
    const cachedHit = findPostInAnyCache(slug);
    if (cachedHit) {
      return cachedHit;
    }

    const apiBase = getWordPressApiBase();
    const url = new URL(`${apiBase}/posts`);
    url.searchParams.set('slug', slug);
    url.searchParams.set('_embed', 'true');

    const res = await fetch(url.toString(), {
      headers: {
        'Accept': 'application/json'
      }
    });

    if (!res.ok) {
      console.warn(`[WordPress] Error HTTP ${res.status} buscando noticia por slug: ${slug}`);
      return null;
    }

    const posts = await res.json();
    if (Array.isArray(posts) && posts.length > 0) {
      return transformWordPressPost(posts[0]);
    }

    return null;
  } catch (error) {
    console.error(`[WordPress] Error buscando noticia ${slug}:`, error);
    return null;
  }
}
