import type { ImageSite } from '../types/site';

export function Image({ image }: { image?: ImageSite | null }) {
  return image?.url?.startsWith('https://res.cloudinary.com/') ? <img className="image-produit" src={image.url} alt={image.texte ?? ''} loading="lazy" /> : null;
}
