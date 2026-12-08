import React from "react";
import { AppShell } from "@/components/desk/AppShell";

export default function DeskLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AppShell>{children}</AppShell>;
}