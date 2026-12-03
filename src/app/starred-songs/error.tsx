"use client";

import { RouteError, type RouteErrorProps } from "@/components/RouteError";

export default function Error(props: RouteErrorProps) {
  return <RouteError {...props} title="Não foi possível carregar os favoritos" backHref="/musics" backLabel="Ver todos os cânticos" />;
}
