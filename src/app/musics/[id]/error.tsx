"use client";

import { RouteError, type RouteErrorProps } from "@/components/RouteError";

export default function Error(props: RouteErrorProps) {
  return <RouteError {...props} title="Não foi possível carregar este cântico" backHref="/musics" backLabel="Ver todos os cânticos" />;
}
