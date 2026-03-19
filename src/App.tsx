/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { 
  Search, 
  Github, 
  Star, 
  GitFork, 
  AlertCircle, 
  Eye, 
  Info, 
  Loader2, 
  X,
  ArrowRight,
  TrendingUp,
  Activity,
  ShieldCheck
} from 'lucide-react';
import { 
  Radar, 
  RadarChart, 
  PolarGrid, 
  PolarAngleAxis, 
  PolarRadiusAxis, 
  ResponsiveContainer,
  Tooltip,
  Legend
} from 'recharts';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import * as d3 from 'd3';
import { fetchRepoData, fetchReadme, fetchRepoTree, parseGitHubUrl, type GitHubRepo, type GitHubTreeItem } from './services/githubService.ts';
import { explainRepo, explainFileOrFolder } from './services/geminiService.ts';

/**
 * Utility for Tailwind class merging
 */
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface RepoState {
  data: GitHubRepo | null;
  tree: GitHubTreeItem[] | null;
  explanation: string;
  loading: boolean;
  error: string | null;
}

interface Node extends d3.SimulationNodeDatum {
  id: string;
  name: string;
  type: 'blob' | 'tree';
  size?: number;
  depth: number;
}

interface Link extends d3.SimulationLinkDatum<Node> {
  source: string;
  target: string;
}

function FileGraph({ tree, repoName, onNodeSelect }: { tree: GitHubTreeItem[]; repoName: string; onNodeSelect: (node: Node) => void }) {
  const containerRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current || !tree.length) return;

    // Clear previous graph
    d3.select(containerRef.current).selectAll('*').remove();

    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;

    const nodes: Node[] = [{ id: 'root', name: repoName, type: 'tree', depth: 0 }];
    const links: Link[] = [];

    // Process tree into nodes and links
    tree.forEach(item => {
      const parts = item.path.split('/');
      const name = parts[parts.length - 1];
      const parentId = parts.length === 1 ? 'root' : parts.slice(0, -1).join('/');
      
      nodes.push({
        id: item.path,
        name,
        type: item.type,
        size: item.size,
        depth: parts.length
      });

      links.push({
        source: parentId,
        target: item.path
      });
    });

    // Limit nodes for performance if repo is massive
    const displayNodes = nodes.slice(0, 300);
    const displayLinks = links.filter(l => 
      displayNodes.find(n => n.id === l.source) && 
      displayNodes.find(n => n.id === l.target)
    );

    const svg = d3.select(containerRef.current)
      .append('svg')
      .attr('width', '100%')
      .attr('height', '100%')
      .attr('viewBox', [0, 0, width, height])
      .attr('style', 'max-width: 100%; height: auto;');

    const g = svg.append('g');

    // Zoom behavior
    svg.call(d3.zoom<SVGSVGElement, unknown>()
      .extent([[0, 0], [width, height]])
      .scaleExtent([0.1, 8])
      .on('zoom', (event) => {
        g.attr('transform', event.transform);
      }));

    const simulation = d3.forceSimulation<Node>(displayNodes)
      .force('link', d3.forceLink<Node, Link>(displayLinks).id(d => d.id).distance(30))
      .force('charge', d3.forceManyBody().strength(-50))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collision', d3.forceCollide<Node>().radius(d => (d.type === 'tree' ? 8 : 4) + 2));

    const link = g.append('g')
      .attr('stroke', '#141414')
      .attr('stroke-opacity', 0.2)
      .selectAll<SVGLineElement, Link>('line')
      .data(displayLinks)
      .join('line')
      .attr('stroke-width', 1);

    const node = g.append('g')
      .selectAll<SVGGElement, Node>('g')
      .data(displayNodes)
      .join('g')
      .attr('class', 'node-group')
      .style('cursor', 'pointer')
      .on('click', (event, d) => {
        onNodeSelect(d);
      })
      .call(d3.drag<SVGGElement, Node>()
        .on('start', dragstarted)
        .on('drag', dragged)
        .on('end', dragended));

    node.append('circle')
      .attr('r', (d: any) => d.id === 'root' ? 10 : (d.type === 'tree' ? 6 : 3))
      .attr('fill', (d: any) => d.id === 'root' ? '#141414' : (d.type === 'tree' ? '#FF4400' : '#888'))
      .attr('stroke', '#fff')
      .attr('stroke-width', 1)
      .attr('class', 'node-circle');

    node.append('title')
      .text((d: any) => `${d.name} (${d.type})${d.size ? ` - ${Math.round(d.size / 1024)}KB` : ''}`);

    // Labels for root and folders
    node.filter((d: any) => d.id === 'root' || d.type === 'tree')
      .append('text')
      .attr('x', 12)
      .attr('y', 4)
      .text((d: any) => d.name)
      .attr('font-size', '8px')
      .attr('font-family', 'monospace')
      .attr('fill', '#141414')
      .attr('opacity', 0.8);

    simulation.on('tick', () => {
      link
        .attr('x1', d => (d.source as any).x)
        .attr('y1', d => (d.source as any).y)
        .attr('x2', d => (d.target as any).x)
        .attr('y2', d => (d.target as any).y);

      node
        .attr('transform', d => `translate(${d.x},${d.y})`);
    });

    function dragstarted(event: any) {
      if (!event.active) simulation.alphaTarget(0.3).restart();
      event.subject.fx = event.subject.x;
      event.subject.fy = event.subject.y;
    }

    function dragged(event: any) {
      event.subject.fx = event.x;
      event.subject.fy = event.y;
    }

    function dragended(event: any) {
      if (!event.active) simulation.alphaTarget(0);
      event.subject.fx = null;
      event.subject.fy = null;
    }

    return () => simulation.stop();
  }, [tree, repoName, onNodeSelect]);

  return <div ref={containerRef} className="w-full h-full" />;
}

export default function App() {
  const [repo1, setRepo1] = useState<RepoState>({ data: null, tree: null, explanation: '', loading: false, error: null });
  const [input1, setInput1] = useState('');
  const [selectedNode, setSelectedNode] = useState<{ node: Node; summary: string; loading: boolean } | null>(null);

  const handleInspect = async (input: string, setRepo: React.Dispatch<React.SetStateAction<RepoState>>) => {
    const parsed = parseGitHubUrl(input);
    if (!parsed) {
      setRepo(prev => ({ ...prev, error: 'Invalid GitHub URL or owner/repo format.' }));
      return;
    }

    setRepo(prev => ({ ...prev, loading: true, error: null }));
    setSelectedNode(null);
    try {
      const data = await fetchRepoData(parsed.owner, parsed.repo);
      const treeData = await fetchRepoTree(parsed.owner, parsed.repo, data.default_branch);
      const readme = await fetchReadme(parsed.owner, parsed.repo);
      const explanation = await explainRepo(data.full_name, data.description, readme);
      setRepo({ data, tree: treeData.tree, explanation, loading: false, error: null });
    } catch (err: any) {
      setRepo(prev => ({ ...prev, loading: false, error: err.message }));
    }
  };

  const handleNodeSelect = useCallback(async (node: Node) => {
    if (!repo1.data) return;
    
    setSelectedNode({ node, summary: '', loading: true });
    try {
      const summary = await explainFileOrFolder(repo1.data.full_name, node.id === 'root' ? '/' : node.id, node.type);
      setSelectedNode({ node, summary, loading: false });
    } catch (err) {
      setSelectedNode({ node, summary: 'Failed to generate summary.', loading: false });
    }
  }, [repo1.data]);

  return (
    <div className="min-h-screen bg-[#E4E3E0] text-[#141414] font-sans selection:bg-[#141414] selection:text-[#E4E3E0]">
      {/* Header */}
      <header className="border-b border-[#141414] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tighter flex items-center gap-2">
            <Github className="w-8 h-8" />
            REPO INSPECTOR
          </h1>
          <p className="font-mono text-xs opacity-60 uppercase tracking-widest mt-1">
            Structural & Technical Analysis v2.0
          </p>
        </div>
      </header>

      <main className="p-6 max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Inputs & Explanations */}
        <div className="lg:col-span-5 space-y-8">
          {/* Input Section */}
          <section className="space-y-4">
            <div className="space-y-2">
              <label className="font-mono text-[10px] uppercase opacity-50">Repository URL</label>
              <div className="relative group">
                <input 
                  type="text" 
                  placeholder="owner/repo or github url"
                  value={input1}
                  onChange={(e) => setInput1(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleInspect(input1, setRepo1)}
                  className="w-full bg-transparent border border-[#141414] p-3 pr-20 text-sm focus:outline-none focus:ring-1 focus:ring-[#141414] transition-all"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {input1 && (
                    <button 
                      onClick={() => { setInput1(''); setRepo1({ data: null, tree: null, explanation: '', loading: false, error: null }); setSelectedNode(null); }}
                      className="p-1 hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                  <button 
                    onClick={() => handleInspect(input1, setRepo1)}
                    disabled={repo1.loading}
                    className="p-1 hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors"
                  >
                    {repo1.loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              {repo1.error && <p className="text-red-600 text-[10px] font-mono">{repo1.error}</p>}
            </div>
          </section>

          {/* AI Explanation */}
          <AnimatePresence mode="wait">
            {repo1.data && (
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="border border-[#141414] p-6 bg-white shadow-[4px_4px_0px_0px_rgba(20,20,20,1)]"
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <img src={repo1.data.owner.avatar_url} className="w-10 h-10 border border-[#141414]" alt="" />
                    <div>
                      <h2 className="text-xl font-bold italic font-serif">{repo1.data.name}</h2>
                      <p className="font-mono text-[10px] opacity-60">{repo1.data.full_name}</p>
                    </div>
                  </div>
                  <a href={repo1.data.html_url} target="_blank" rel="noopener noreferrer" className="p-2 border border-[#141414] hover:bg-[#141414] hover:text-[#E4E3E0] transition-all">
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </div>
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-widest opacity-50">
                    <Info className="w-3 h-3" />
                    AI Analysis
                  </div>
                  <p className="text-sm leading-relaxed text-justify">
                    {repo1.explanation || "Fetching AI analysis..."}
                  </p>
                </div>

                {/* Quick Stats */}
                <div className="grid grid-cols-2 gap-4 mt-8 pt-8 border-t border-[#141414]/10">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 opacity-50">
                      <Star className="w-3 h-3" />
                      <span className="font-mono text-[8px] uppercase">Stars</span>
                    </div>
                    <span className="text-lg font-bold tabular-nums">{repo1.data.stargazers_count.toLocaleString()}</span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 opacity-50">
                      <GitFork className="w-3 h-3" />
                      <span className="font-mono text-[8px] uppercase">Forks</span>
                    </div>
                    <span className="text-lg font-bold tabular-nums">{repo1.data.forks_count.toLocaleString()}</span>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Node Summary Panel */}
          <AnimatePresence>
            {selectedNode && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="border border-[#141414] p-6 bg-[#141414] text-[#E4E3E0] shadow-[4px_4px_0px_0px_rgba(20,20,20,0.2)]"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    {selectedNode.node.type === 'tree' ? <GitFork className="w-4 h-4 text-[#FF4400]" /> : <Activity className="w-4 h-4 text-[#888]" />}
                    <h3 className="font-mono text-xs uppercase tracking-widest font-bold truncate max-w-[200px]">
                      {selectedNode.node.name}
                    </h3>
                  </div>
                  <button onClick={() => setSelectedNode(null)} className="opacity-50 hover:opacity-100 transition-opacity">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                
                <div className="space-y-4">
                  <div className="font-mono text-[8px] uppercase opacity-50 flex items-center gap-2">
                    <Info className="w-3 h-3" />
                    Item Summary
                  </div>
                  {selectedNode.loading ? (
                    <div className="flex items-center gap-2 text-xs font-mono opacity-50">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Analyzing structural role...
                    </div>
                  ) : (
                    <p className="text-xs font-mono leading-relaxed italic">
                      "{selectedNode.summary}"
                    </p>
                  )}
                  <div className="pt-4 border-t border-white/10 flex items-center justify-between font-mono text-[8px] uppercase opacity-40">
                    <span>Type: {selectedNode.node.type}</span>
                    {selectedNode.node.size && <span>Size: {Math.round(selectedNode.node.size / 1024)}KB</span>}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Column: Structural Graph */}
        <div className="lg:col-span-7 space-y-8">
          <div className="border border-[#141414] p-6 bg-white shadow-[4px_4px_0px_0px_rgba(20,20,20,1)] h-[600px] flex flex-col relative overflow-hidden">
            <div className="flex items-center justify-between mb-6 z-10">
              <h3 className="font-mono text-xs uppercase tracking-widest font-bold">Structural Spider Graph</h3>
              <div className="flex items-center gap-4 text-[10px] font-mono opacity-50">
                <div className="flex items-center gap-1">
                  <div className="w-2 h-2 rounded-full bg-[#FF4400]" />
                  <span>Folder</span>
                </div>
                <div className="flex items-center gap-1">
                  <div className="w-2 h-2 rounded-full bg-[#888]" />
                  <span>File</span>
                </div>
              </div>
            </div>
            
            <div className="flex-1 relative">
              {repo1.tree ? (
                <FileGraph tree={repo1.tree} repoName={repo1.data?.name || 'root'} onNodeSelect={handleNodeSelect} />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-center p-12 opacity-20">
                  <Activity className="w-12 h-12 mb-4 animate-pulse" />
                  <p className="font-mono text-xs uppercase tracking-widest">Awaiting Repository Input</p>
                </div>
              )}
            </div>

            {/* Graph Controls Hint */}
            <div className="absolute bottom-4 left-6 z-10 font-mono text-[8px] uppercase opacity-30">
              Drag to pan • Scroll to zoom • CLICK NODES TO INSPECT
            </div>
          </div>

          {/* Structural Insight */}
          <div className="border border-[#141414] p-6 bg-[#141414] text-[#E4E3E0]">
            <div className="flex items-center gap-2 mb-4">
              <Activity className="w-4 h-4 text-emerald-400" />
              <h3 className="font-mono text-xs uppercase tracking-widest">Structural Insight</h3>
            </div>
            <p className="text-xs font-mono leading-relaxed opacity-80">
              This visualization represents the repository's internal architecture. Highly clustered nodes indicate complex sub-directories, while long branches suggest specialized modules. The "importance" is derived from the hierarchical depth and file distribution.
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="mt-12 border-t border-[#141414] p-8 text-center">
        <div className="flex items-center justify-center gap-4 mb-4">
          <ShieldCheck className="w-5 h-5" />
          <span className="font-mono text-[10px] uppercase tracking-widest opacity-50">Structural Integrity Analysis</span>
        </div>
        <p className="text-[10px] font-mono opacity-40 max-w-md mx-auto">
          Unauthenticated GitHub API requests are limited. Large repositories are capped at the first 300 nodes for performance.
        </p>
      </footer>
    </div>
  );
}
