"use client";

import { useTranslations } from "next-intl";

import { useState } from "react";
import { Globe, Check, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useInstance } from "@/providers/instance-provider";
import { isValidInstanceUrl } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function InstanceSwitcher() {
  const t = useTranslations("layoutMisc");
  const { instances, activeInstance, switchInstance, addInstance, removeInstance, instanceStatuses, refreshStatuses } = useInstance();
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [apiKey, setApiKey] = useState("");

  const [adding, setAdding] = useState(false);

  const handleAdd = async () => {
    if (!name.trim() || !url.trim()) return;
    const trimmedUrl = url.trim().replace(/\/$/, "");
    if (!isValidInstanceUrl(trimmedUrl)) {
      toast.error(t("invalidInstanceUrlPrivate_yrTW"));
      return;
    }
    setAdding(true);
    try {
      await addInstance({
        name: name.trim(),
        url: trimmedUrl,
        apiKey: apiKey.trim() || "",
      });
      setAddOpen(false);
      setName("");
      setUrl("");
      setApiKey("");
    } catch {
      toast.error(t("failedToAddInstance_x8Jq"));
    } finally {
      setAdding(false);
    }
  };

  return (
    <>
      <DropdownMenu onOpenChange={(open) => { if (open) refreshStatuses(); }}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="gap-2">
            <Globe className="size-4" />
            <span className="hidden sm:inline text-sm">{activeInstance.name}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {instances.map((inst) => (
            <DropdownMenuItem
              key={inst.id}
              className="flex items-center justify-between"
              onClick={() => {
                if (inst.id !== activeInstance.id) switchInstance(inst.id);
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                {inst.id === activeInstance.id && <Check className="size-4 text-success shrink-0" />}
                {inst.id !== activeInstance.id && <div className="size-4 shrink-0" />}
                <span className={`size-2 rounded-full shrink-0 ${instanceStatuses[inst.id] === true ? "bg-success" : instanceStatuses[inst.id] === false ? "bg-destructive" : "bg-muted-foreground"}`} />
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{inst.name}</div>
                  {inst.url && (
                    <div className="text-xs text-muted-foreground truncate">{inst.url}</div>
                  )}
                </div>
              </div>
              {inst.id !== "local" && (
                <button
                  className="ml-2 p-1 hover:text-destructive shrink-0"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeInstance(inst.id);
                  }}
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setAddOpen(true)}>
            <Plus className="size-4 mr-2" />
            {t("addInstance_O2iO")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("addArtifactKeeperInstance_vhne")}</DialogTitle>
            <DialogDescription>
              {t("connectToARemote_HVV3")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="inst-name">{t("name_cJoj")}</Label>
              <Input
                id="inst-name"
                placeholder={t("production_33D8")}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="inst-url">URL</Label>
              <Input
                id="inst-url"
                placeholder="https://artifacts.example.com"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="inst-key">{t("apiKey_R6zS")}</Label>
              <Input
                id="inst-key"
                placeholder={t("optionalStoredEncryptedOn_JIJo")}
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              {t("cancel_d9SE")}
            </Button>
            <Button onClick={handleAdd} disabled={!name.trim() || !url.trim() || adding}>
              {adding ? "Adding..." : "Add Instance"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
