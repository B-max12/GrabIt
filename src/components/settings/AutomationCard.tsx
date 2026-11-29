import React, { useState } from "react";
import {
  Archive,
  FolderOpen,
  Plus,
  Terminal,
  Trash2,
  Workflow,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useSettingsStore } from "@/stores/settingsStore";
import { pickFolder } from "@/services/systemService";
import type { RoutingRule } from "@/types/schedule";

export const AutomationCard: React.FC = () => {
  const autoExtract = useSettingsStore((s) => s.autoExtractArchives ?? false);
  const deleteAfterExtract = useSettingsStore((s) => s.autoExtractDeleteArchive ?? false);
  const script = useSettingsStore((s) => s.postDownloadScript ?? "");
  const routingRules = useSettingsStore((s) => s.smartRoutingRules ?? []);
  const updateSettings = useSettingsStore((s) => s.update);

  const [newRuleName, setNewRuleName] = useState("");
  const [newRuleExts, setNewRuleExts] = useState("");
  const [newRuleDir, setNewRuleDir] = useState("");
  const [showAddRule, setShowAddRule] = useState(false);

  const handlePickFolder = async () => {
    const selected = await pickFolder();
    if (selected) {
      setNewRuleDir(selected);
    }
  };

  const handleAddRule = () => {
    if (!newRuleName.trim() || !newRuleDir.trim()) return;

    const exts = newRuleExts
      .split(",")
      .map((e) => e.trim().replace(/^\./, ""))
      .filter(Boolean);

    const newRule: RoutingRule = {
      id: String(Date.now()),
      name: newRuleName.trim(),
      enabled: true,
      matchCategory: null,
      matchExtensions: exts,
      targetDir: newRuleDir.trim(),
    };

    updateSettings({
      smartRoutingRules: [...routingRules, newRule],
    });

    setNewRuleName("");
    setNewRuleExts("");
    setNewRuleDir("");
    setShowAddRule(false);
  };

  const handleToggleRule = (id: string, enabled: boolean) => {
    updateSettings({
      smartRoutingRules: routingRules.map((r) =>
        r.id === id ? { ...r, enabled } : r
      ),
    });
  };

  const handleDeleteRule = (id: string) => {
    updateSettings({
      smartRoutingRules: routingRules.filter((r) => r.id !== id),
    });
  };

  return (
    <section className="card p-6 space-y-5">
      <div>
        <div className="flex items-center gap-2">
          <Workflow className="w-5 h-5 text-accent" />
          <h2 className="text-base font-semibold">Post-Download Automation</h2>
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          Execute automatic archive extraction, custom terminal scripts, and smart folder routing upon download completion.
        </p>
      </div>

      {/* Archive Extraction Section */}
      <div className="space-y-3 pt-1">
        <h3 className="text-xs font-semibold text-text-primary uppercase tracking-wider flex items-center gap-1.5">
          <Archive className="w-3.5 h-3.5 text-accent" /> Archive Auto-Extraction
        </h3>

        <div className="flex items-center justify-between py-1">
          <div className="space-y-0.5">
            <Label htmlFor="auto-extract" className="text-xs font-medium cursor-pointer">
              Automatically Extract Completed Archives
            </Label>
            <p className="text-[11px] text-muted-foreground">
              Unpack .zip, .tar.gz, .tgz, and .tar archives into their own subfolder.
            </p>
          </div>
          <Switch
            id="auto-extract"
            checked={autoExtract}
            onCheckedChange={(val) => updateSettings({ autoExtractArchives: val })}
          />
        </div>

        {autoExtract && (
          <div className="flex items-center justify-between py-1 pl-4 border-l-2 border-accent/40">
            <div className="space-y-0.5">
              <Label htmlFor="delete-archive" className="text-xs font-medium cursor-pointer">
                Delete Archive File After Extraction
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Move archive to trash / delete original archive once unpacked.
              </p>
            </div>
            <Switch
              id="delete-archive"
              checked={deleteAfterExtract}
              onCheckedChange={(val) =>
                updateSettings({ autoExtractDeleteArchive: val })
              }
            />
          </div>
        )}
      </div>

      {/* Custom Post-Download Hook Script */}
      <div className="space-y-2 pt-2 border-t border-border/40">
        <h3 className="text-xs font-semibold text-text-primary uppercase tracking-wider flex items-center gap-1.5">
          <Terminal className="w-3.5 h-3.5 text-accent" /> Post-Download Shell Script Hook
        </h3>
        <p className="text-[11px] text-muted-foreground">
          Command or script to execute on download completion. Environment variables provided:{" "}
          <code className="text-accent font-mono text-[10px]">$GRABIT_FILE_PATH</code>,{" "}
          <code className="text-accent font-mono text-[10px]">$GRABIT_FILE_NAME</code>,{" "}
          <code className="text-accent font-mono text-[10px]">$GRABIT_CATEGORY</code>.
        </p>
        <Input
          value={script}
          onChange={(e) => updateSettings({ postDownloadScript: e.target.value })}
          placeholder='notify-send "Grabit" "Downloaded $GRABIT_FILE_NAME"'
          className="text-xs font-mono h-8 bg-surface-subtle"
        />
      </div>

      {/* Smart Routing Rules */}
      <div className="space-y-3 pt-2 border-t border-border/40">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-text-primary uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-accent" /> Smart File Routing
          </h3>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setShowAddRule(!showAddRule)}
            className="h-6 text-[11px] px-2 flex items-center gap-1"
          >
            <Plus className="w-3 h-3" /> Add Rule
          </Button>
        </div>

        {showAddRule && (
          <div className="p-3 rounded-lg border border-border/50 bg-surface-subtle space-y-3">
            <h4 className="text-xs font-semibold text-text-primary">Create Smart Routing Rule</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Input
                placeholder="Rule Name (e.g. PDF Invoices)"
                value={newRuleName}
                onChange={(e) => setNewRuleName(e.target.value)}
                className="text-xs h-7"
              />
              <Input
                placeholder="Extensions: pdf, docx, txt"
                value={newRuleExts}
                onChange={(e) => setNewRuleExts(e.target.value)}
                className="text-xs h-7"
              />
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="Target Directory"
                value={newRuleDir}
                onChange={(e) => setNewRuleDir(e.target.value)}
                className="text-xs h-7 flex-1"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handlePickFolder}
                className="h-7 px-2 shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
              </Button>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowAddRule(false)}
                className="h-6 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={handleAddRule}
                disabled={!newRuleName.trim() || !newRuleDir.trim()}
                className="h-6 text-xs"
              >
                Save Rule
              </Button>
            </div>
          </div>
        )}

        {routingRules.length === 0 ? (
          <p className="text-xs text-muted-foreground italic py-1">
            No smart routing rules defined. Completed downloads remain in their designated category folders.
          </p>
        ) : (
          <div className="space-y-2">
            {routingRules.map((rule) => (
              <div
                key={rule.id}
                className="flex items-center justify-between p-2.5 rounded-lg border border-border/30 bg-surface-subtle/50 text-xs gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-text-primary">{rule.name}</span>
                    {rule.matchExtensions.map((ext) => (
                      <Badge key={ext} variant="secondary" className="text-[10px] px-1 py-0">
                        .{ext}
                      </Badge>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground truncate font-mono mt-0.5">
                    → {rule.targetDir}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <Switch
                    checked={rule.enabled}
                    onCheckedChange={(val) => handleToggleRule(rule.id, val)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDeleteRule(rule.id)}
                    className="h-7 w-7 p-0 text-muted-foreground hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
