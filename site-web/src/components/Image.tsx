import type { ImageSite } from '../types/site';

export function Image({ image, className = 'image-produit', eager = false }: { image?: ImageSite | null; className?: string; eager?: boolean }) {
  return image?.url && (image.url.startsWith('https://res.cloudinary.com/') || /^\/(images\/[\w-]+\.jpg|logo\.png)$/.test(image.url))
    ? <img className={className} src={image.url} alt={image.texte ?? ''} loading={eager ? 'eager' : 'lazy'} decoding="async" />
    : null;
}
