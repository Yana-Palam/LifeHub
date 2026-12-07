"use client";

import { X } from "lucide-react";
import type { ReactNode } from "react";

import { DESKTOP_MEDIA_QUERY, useMediaQuery } from "@/shared/hooks/use-media-query";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/shared/ui/drawer";

/**
 * Панель форми (DESIGN.md §6 «Форма операції»): на телефоні (< 768 px) — скляна висувна панель
 * знизу, на ширших екранах — діалог. Керується ззовні (`open`/`onOpenChange`); вміст
 * монтується лише у відкритому стані, тож форма щоразу починається з актуальних значень.
 * Необов'язковий `trigger` (кнопка) обгортається в Trigger Radix: він відкриває панель, має
 * `aria-haspopup`/`aria-expanded`, і після закриття фокус повертається на нього.
 */
export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  description,
  trigger,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  trigger?: ReactNode;
  children: ReactNode;
}) {
  const desktop = useMediaQuery(DESKTOP_MEDIA_QUERY);

  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? (
              <DialogDescription>{description}</DialogDescription>
            ) : (
              <DialogDescription className="sr-only">{title}</DialogDescription>
            )}
          </DialogHeader>
          {children}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      {trigger ? <DrawerTrigger asChild>{trigger}</DrawerTrigger> : null}
      <DrawerContent className="mx-auto max-h-[92dvh]! w-full max-w-lg rounded-t-sheet! border-glass-border bg-glass-strong shadow-glass glass-blur-strong">
        <DrawerHeader className="relative px-5 pt-3 pb-2 text-left!">
          <DrawerTitle className="text-xl/7 font-bold">{title}</DrawerTitle>
          {description ? (
            <DrawerDescription className="text-[13px]/[18px] font-medium">
              {description}
            </DrawerDescription>
          ) : (
            <DrawerDescription className="sr-only">{title}</DrawerDescription>
          )}
          <DrawerClose asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Закрити"
              className="absolute top-1 right-3 size-11 pressable rounded-full"
            >
              <X className="size-5" aria-hidden="true" />
            </Button>
          </DrawerClose>
        </DrawerHeader>
        <div className="overflow-y-auto px-5 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
