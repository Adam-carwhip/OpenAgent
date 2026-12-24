import { useState } from 'react';
import { Plus, Trash2, Plug, Sparkles, ArrowUpRight } from 'lucide-react';
import { AgentPlugin, AgentSkill, ViewId } from '../types';

interface SkillsPluginsPanelProps {
  skills: AgentSkill[];
  plugins: AgentPlugin[];
  onChangeSkills: (next: AgentSkill[]) => void;
  onChangePlugins: (next: AgentPlugin[]) => void;
  onNavigate: (view: ViewId) => void;
}

export function SkillsPluginsPanel({
  skills,
  plugins,
  onChangeSkills,
  onChangePlugins,
  onNavigate,
}: SkillsPluginsPanelProps) {
  const [tab, setTab] = useState<'skills' | 'plugins'>('skills');

  const [sName, setSName] = useState('');
  const [sDesc, setSDesc] = useState('');
  const [sInst, setSInst] = useState('');

  const [pName, setPName] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pEndpoint, setPEndpoint] = useState('');

  const addSkill = () => {
    if (!sName.trim() || !sInst.trim()) return;
    onChangeSkills([
      ...skills,
      {
        id: `skill-${Date.now()}`,
        name: sName.trim(),
        description: sDesc.trim() || 'Custom agent skill',
        instruction: sInst.trim(),
        enabled: true,
      },
    ]);
    setSName('');
    setSDesc('');
    setSInst('');
  };

  const addPlugin = () => {
    if (!pName.trim()) return;
    onChangePlugins([
      ...plugins,
      {
        id: `plugin-${Date.now()}`,
        name: pName.trim(),
        description: pDesc.trim() || 'Custom webhook plugin',
        kind: 'webhook',
        endpoint: pEndpoint.trim(),
        enabled: true,
      },
    ]);
    setPName('');
    setPDesc('');
    setPEndpoint('');
  };

  const openPluginTarget = (plugin: AgentPlugin) => {
    if (plugin.kind === 'browser') onNavigate('browser');
    else if (plugin.kind === 'media') onNavigate('skydive');
    else if (plugin.kind === 'bridge') onNavigate('terminal');
  };

  return (
    <div className="h-full overflow-y-auto bg-neutral-50 dark:bg-neutral-950">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-5">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">
              Skills & Plugins
            </h1>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Add custom instructions that automatically guide OpenAgent in game dev and coding, and manage connected plugins.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-200/70 dark:bg-neutral-900 self-start">
            <button
              type="button"
              onClick={() => setTab('skills')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                tab === 'skills'
                  ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                  : 'text-neutral-500'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Skills ({skills.filter((s) => s.enabled).length})
            </button>
            <button
              type="button"
              onClick={() => setTab('plugins')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                tab === 'plugins'
                  ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                  : 'text-neutral-500'
              }`}
            >
              <Plug className="h-3.5 w-3.5" />
              Plugins ({plugins.filter((p) => p.enabled).length})
            </button>
          </div>
        </div>

        {tab === 'skills' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-3">
              {skills.map((skill) => (
                <div
                  key={skill.id}
                  className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        {skill.name}
                      </div>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                        {skill.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onChangeSkills(
                            skills.map((s) => (s.id === skill.id ? { ...s, enabled: !s.enabled } : s))
                          )
                        }
                        aria-pressed={skill.enabled}
                        className={`relative h-6 w-11 rounded-full border transition-colors ${
                          skill.enabled
                            ? 'bg-neutral-900 border-neutral-900 dark:bg-white dark:border-white'
                            : 'bg-neutral-200 border-neutral-300 dark:bg-neutral-800 dark:border-neutral-700'
                        }`}
                      >
                        <span
                          className={`block h-4 w-4 rounded-full transition-transform ${
                            skill.enabled
                              ? 'bg-white dark:bg-neutral-900 translate-x-[22px]'
                              : 'bg-white dark:bg-neutral-400 translate-x-0.5'
                          }`}
                        />
                      </button>
                      {!skill.builtIn && (
                        <button
                          type="button"
                          onClick={() => onChangeSkills(skills.filter((s) => s.id !== skill.id))}
                          className="text-neutral-400 hover:text-red-600 dark:hover:text-red-400"
                          aria-label="Delete skill"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="text-xs font-mono text-neutral-600 dark:text-neutral-400 bg-neutral-50 dark:bg-neutral-900 rounded-lg p-2.5 leading-relaxed">
                    {skill.instruction}
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                addSkill();
              }}
              className="lg:col-span-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-3"
            >
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Add New Skill
              </h2>
              <input
                type="text"
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="Skill name (e.g. Godot Shader Expert)"
                className="w-full h-10 px-3 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs sm:text-sm"
              />
              <input
                type="text"
                value={sDesc}
                onChange={(e) => setSDesc(e.target.value)}
                placeholder="Short description"
                className="w-full h-10 px-3 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs sm:text-sm"
              />
              <textarea
                rows={4}
                value={sInst}
                onChange={(e) => setSInst(e.target.value)}
                placeholder="Write the instructions the agent should follow whenever this skill is enabled..."
                className="w-full p-3 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs sm:text-sm resize-none"
              />
              <button
                type="submit"
                disabled={!sName.trim() || !sInst.trim()}
                className="w-full inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
                Add & Enable
              </button>
            </form>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-3">
              {plugins.map((plugin) => (
                <div
                  key={plugin.id}
                  className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      {plugin.name}
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {plugin.description}
                    </p>
                    {plugin.endpoint && (
                      <div className="text-[11px] font-mono text-neutral-400 mt-1 truncate">
                        {plugin.endpoint}
                      </div>
                    )}
                    {plugin.kind !== 'webhook' && (
                      <button
                        type="button"
                        onClick={() => openPluginTarget(plugin)}
                        className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium underline underline-offset-4 text-neutral-800 dark:text-neutral-200"
                      >
                        Open plugin
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onChangePlugins(
                          plugins.map((p) => (p.id === plugin.id ? { ...p, enabled: !p.enabled } : p))
                        )
                      }
                      aria-pressed={plugin.enabled}
                      className={`relative h-6 w-11 rounded-full border transition-colors ${
                        plugin.enabled
                          ? 'bg-neutral-900 border-neutral-900 dark:bg-white dark:border-white'
                          : 'bg-neutral-200 border-neutral-300 dark:bg-neutral-800 dark:border-neutral-700'
                      }`}
                    >
                      <span
                        className={`block h-4 w-4 rounded-full transition-transform ${
                          plugin.enabled
                            ? 'bg-white dark:bg-neutral-900 translate-x-[22px]'
                            : 'bg-white dark:bg-neutral-400 translate-x-0.5'
                        }`}
                      />
                    </button>
                    {!plugin.builtIn && (
                      <button
                        type="button"
                        onClick={() => onChangePlugins(plugins.filter((p) => p.id !== plugin.id))}
                        className="text-neutral-400 hover:text-red-600 dark:hover:text-red-400"
                        aria-label="Delete plugin"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                addPlugin();
              }}
              className="lg:col-span-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-3"
            >
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Add Custom Plugin / Webhook
              </h2>
              <input
                type="text"
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                placeholder="Plugin name (e.g. GitHub / Discord)"
                className="w-full h-10 px-3 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs sm:text-sm"
              />
              <input
                type="text"
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
                placeholder="What does this plugin do?"
                className="w-full h-10 px-3 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs sm:text-sm"
              />
              <input
                type="url"
                value={pEndpoint}
                onChange={(e) => setPEndpoint(e.target.value)}
                placeholder="https://api.example.com/webhook"
                className="w-full h-10 px-3 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs sm:text-sm font-mono"
              />
              <button
                type="submit"
                disabled={!pName.trim()}
                className="w-full inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
                Add Plugin
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
