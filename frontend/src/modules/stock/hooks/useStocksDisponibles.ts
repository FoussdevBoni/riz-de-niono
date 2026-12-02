import { useMemo } from 'react';

import { useQuery } from '@tanstack/react-query';
import { stockService } from '../services/stockService';
import type { StockProduit } from '../types/stockTypes';

/** Clé d'un stock par format. */
export const cleStock = (produitId: string, formatId?: string | null) => (formatId ? `${produitId}:${formatId}` : produitId);

/**
 * Stocks disponibles pour informer les saisies (sans droit stock : carte vide). Deux clés par stock :
 * « produit:format » pour chaque format, et « produit » pour le format d'origine (quantité en unité de base).
 * L'information est indicative : chaque validation contrôle le stock dans sa transaction.
 */
export function useStocksDisponibles(actif: boolean): Map<string, StockProduit> {
  const { data: stocks } = useQuery({
    queryKey: ['stock', 'disponibilites'],
    enabled: actif,
    retry: false,
    queryFn: async ({ signal }) => {
      const premiere = await stockService.listerStocks({ page: 1, taille_page: 100 }, signal);
      const items = [...premiere.items];
      for (let page = 2; (page - 1) * premiere.taille_page < premiere.total; page++) {
        const suivante = await stockService.listerStocks({ page, taille_page: premiere.taille_page }, signal);
        items.push(...suivante.items);
      }
      return items;
    },
  });
  return useMemo(() => {
    const carte = new Map<string, StockProduit>();
    for (const stock of actif ? stocks ?? [] : []) {
      carte.set(cleStock(stock.produit_id, stock.format_id), stock);
      if (stock.format_origine) carte.set(stock.produit_id, stock);
    }
    return carte;
  }, [actif, stocks]);
}
