import { createContext, useContext } from 'react';

/** Relógio injetável (testes). Só define o período inicial dos indicadores; nenhuma regra de negócio. */
export const RelogioContexto = createContext<() => Date>(() => new Date());
export const useAgora = (): (() => Date) => useContext(RelogioContexto);
