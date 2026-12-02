"use client";

import { useEffect, useState } from "react";
import { HelpCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SongSheet } from "@/components/music/SongSheet";

const EXAMPLES = [
  {
    title: "Acordes juntos",
    text: "Sem espaços: pertencem à linha de letra por baixo, sem posição exata.",
    source: "[G][D][Em][C]\nO Senhor é meu pastor",
  },
  {
    title: "Acordes na posição exata",
    text: "Escreve o acorde imediatamente antes da sílaba onde muda.",
    source: "[G]O Senhor [D]é meu [Em]pastor",
  },
  {
    title: "Passagens instrumentais",
    text: "Separados por espaços, numa linha só: introduções, interlúdios e finais.",
    source: "Intro:\n[C] [G] [E]",
  },
  {
    title: "Refrão e anotações",
    text: "Negrito com **asteriscos**. Texto como [Bis] ou [Coro] não é um acorde.",
    source: "**[C]Aleluia, [F]aleluia** [Bis]",
  },
];

export function ChordGuideButton() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!localStorage.getItem("chord-guide-seen-v2")) setOpen(true);
  }, []);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) localStorage.setItem("chord-guide-seen-v2", "true");
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} className="flex items-center gap-1">
        <HelpCircle className="h-4 w-4" aria-hidden="true" />
        Sistema de Acordes
      </Button>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Como escrever acordes</DialogTitle>
            <DialogDescription>
              Escreve a letra e põe cada acorde entre parênteses retos. O Cantólico percebe o resto, linha a linha.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            {EXAMPLES.map(example => (
              <section key={example.title} className="rounded-lg border border-border p-4">
                <h3 className="font-semibold">{example.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{example.text}</p>
                <pre className="mt-3 whitespace-pre-wrap rounded bg-muted p-2 font-mono text-xs">{example.source}</pre>
                <SongSheet source={example.source} className="mt-3 text-sm" />
              </section>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
