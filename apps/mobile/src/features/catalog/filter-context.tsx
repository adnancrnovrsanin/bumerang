import type { TermFilterInput } from '@bumerang/backend/convex/lib/availability';
import type { EquipmentType } from '@bumerang/backend/convex/lib/equipmentMeta';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type JSX,
  type ReactNode,
} from 'react';

export type CatalogFilterContextValue = {
  search: string;
  setSearch: (value: string) => void;
  type: EquipmentType | null;
  setType: (value: EquipmentType | null) => void;
  term: TermFilterInput | null;
  setTerm: (value: TermFilterInput | null) => void;
  reset: () => void;
};

const CatalogFilterContext = createContext<CatalogFilterContextValue | null>(null);

/** Holds catalog search, equipment type, and term filters across the `(app)` stack. */
export function CatalogFilterProvider({ children }: { children: ReactNode }): JSX.Element {
  const [search, setSearch] = useState('');
  const [type, setType] = useState<EquipmentType | null>(null);
  const [term, setTerm] = useState<TermFilterInput | null>(null);

  const reset = useCallback(() => {
    setSearch('');
    setType(null);
    setTerm(null);
  }, []);

  const value = useMemo<CatalogFilterContextValue>(
    () => ({
      search,
      setSearch,
      type,
      setType,
      term,
      setTerm,
      reset,
    }),
    [search, type, term, reset],
  );

  return <CatalogFilterContext.Provider value={value}>{children}</CatalogFilterContext.Provider>;
}

/** Reads the shared catalog filter state; throws if called outside `CatalogFilterProvider`. */
export function useCatalogFilter(): CatalogFilterContextValue {
  const context = useContext(CatalogFilterContext);
  if (context === null) {
    throw new Error('useCatalogFilter must be used within a CatalogFilterProvider');
  }
  return context;
}
