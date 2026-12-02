import { useMemo } from 'react';

import { useListeReference } from '../../../hooks/useOptionsReference';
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
  const stocks = useListeReference(
    actif ? async (signal) => (await stockService.listerStocks({ taille_page: 100 }, signal)).items : null,
    [actif],
  );
  return useMemo(() => {
    const carte = new Map<string, StockProduit>();
    for (const stock of stocks) {
      carte.set(cleStock(stock.produit_id, stock.format_id), stock);
      if (stock.format_origine) carte.set(stock.produit_id, stock);
    }
    return carte;
  }, [stocks]);
}
