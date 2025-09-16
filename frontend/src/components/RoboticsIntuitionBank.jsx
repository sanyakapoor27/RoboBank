import React, { useState, useEffect, useRef } from 'react';
import { Play, RotateCcw, Search, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Zap, Brain } from 'lucide-react';

const API_BASE = 'http://localhost:8000';

const RoboticsIntuitionBank = () => {
  const canvasRef = useRef(null);
  const [commands, setCommands] = useState([]);
  const [currentTrajectory, setCurrentTrajectory] = useState(null);
  const [memories, setMemories] = useState([]);
  const [suggestedAction, setSuggestedAction] = useState(null);
  const [neighbors, setNeighbors] = useState([]);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isQuerying, setIsQuerying] = useState(false);
  const [animationId, setAnimationId] = useState(null);

  // Canvas dimensions and scale
  const CANVAS_WIDTH = 600;
  const CANVAS_HEIGHT = 600;
  const WORLD_WIDTH = 10;
  const WORLD_HEIGHT = 10;
  const SCALE = CANVAS_WIDTH / WORLD_WIDTH;

  useEffect(() => {
    drawCanvas();
    fetchMemories();
  }, [currentTrajectory, memories, suggestedAction]);

  const drawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    
    // Clear canvas with dark background
    const gradient = ctx.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    gradient.addColorStop(0, '#0f0f23');
    gradient.addColorStop(1, '#1a1a2e');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    
    // Draw grid with glow effect
    ctx.strokeStyle = 'rgba(0, 204, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.shadowColor = 'rgba(0, 204, 255, 0.3)';
    ctx.shadowBlur = 2;
    
    for (let i = 0; i <= WORLD_WIDTH; i++) {
      ctx.beginPath();
      ctx.moveTo(i * SCALE, 0);
      ctx.lineTo(i * SCALE, CANVAS_HEIGHT);
      ctx.stroke();
    }
    for (let i = 0; i <= WORLD_HEIGHT; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * SCALE);
      ctx.lineTo(CANVAS_WIDTH, i * SCALE);
      ctx.stroke();
    }
    
    ctx.shadowBlur = 0;
    
    // Draw obstacles with metallic effect
    const obstacleGradient = ctx.createLinearGradient(4 * SCALE, 4 * SCALE, 6 * SCALE, 6 * SCALE);
    obstacleGradient.addColorStop(0, '#4a5568');
    obstacleGradient.addColorStop(1, '#2d3748');
    ctx.fillStyle = obstacleGradient;
    ctx.fillRect(4 * SCALE, 4 * SCALE, 2 * SCALE, 2 * SCALE);
    
    // Add obstacle border glow
    ctx.strokeStyle = 'rgba(255, 68, 68, 0.5)';
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(255, 68, 68, 0.3)';
    ctx.shadowBlur = 5;
    ctx.strokeRect(4 * SCALE, 4 * SCALE, 2 * SCALE, 2 * SCALE);
    ctx.shadowBlur = 0;
    
    // Draw current trajectory with animated glow
    if (currentTrajectory && currentTrajectory.trajectory_path) {
      const path = currentTrajectory.trajectory_path;
      if (path.length > 1) {
        const color = currentTrajectory.outcome === 'safe' ? '#00ff88' : 
                     currentTrajectory.outcome === 'unsafe' ? '#ff4444' : '#ffaa00';
        
        // Draw trail with gradient
        for (let i = 1; i < path.length; i++) {
          const alpha = i / path.length;
          ctx.strokeStyle = color + Math.floor(alpha * 255).toString(16).padStart(2, '0');
          ctx.lineWidth = 3 + alpha * 2;
          ctx.shadowColor = color;
          ctx.shadowBlur = 10;
          
          ctx.beginPath();
          ctx.moveTo(path[i-1][0] * SCALE, path[i-1][1] * SCALE);
          ctx.lineTo(path[i][0] * SCALE, path[i][1] * SCALE);
          ctx.stroke();
        }
        
        ctx.shadowBlur = 0;
        
        // Draw robot at final position with pulsing effect
        const finalPos = path[path.length - 1];
        const time = Date.now() * 0.005;
        const pulseScale = 1 + 0.2 * Math.sin(time);
        
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 15;
        ctx.beginPath();
        ctx.arc(finalPos[0] * SCALE, finalPos[1] * SCALE, 8 * pulseScale, 0, 2 * Math.PI);
        ctx.fill();
        ctx.shadowBlur = 0;
        
        // Draw direction indicator
        if (currentTrajectory.final_state) {
          const theta = currentTrajectory.final_state.theta;
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(finalPos[0] * SCALE, finalPos[1] * SCALE);
          ctx.lineTo(
            finalPos[0] * SCALE + 20 * Math.cos(theta),
            finalPos[1] * SCALE + 20 * Math.sin(theta)
          );
          ctx.stroke();
        }
      }
    }
    
    // Draw suggested action arrow with special effects
    if (suggestedAction && currentTrajectory) {
      const path = currentTrajectory.trajectory_path;
      if (path && path.length > 0) {
        const lastPos = path[path.length - 1];
        const [v, omega] = suggestedAction;
        
        // Animated suggestion arrow
        const time = Date.now() * 0.01;
        const glowIntensity = 0.5 + 0.5 * Math.sin(time);
        
        ctx.strokeStyle = '#00ccff';
        ctx.lineWidth = 6;
        ctx.shadowColor = '#00ccff';
        ctx.shadowBlur = 20 * glowIntensity;
        
        ctx.beginPath();
        ctx.moveTo(lastPos[0] * SCALE, lastPos[1] * SCALE);
        
        const arrowLen = Math.min(v * 40, 60);
        const angle = currentTrajectory.final_state ? currentTrajectory.final_state.theta + omega : omega;
        const endX = lastPos[0] * SCALE + arrowLen * Math.cos(angle);
        const endY = lastPos[1] * SCALE + arrowLen * Math.sin(angle);
        ctx.lineTo(endX, endY);
        ctx.stroke();
        
        // Arrow head
        ctx.fillStyle = '#00ccff';
        ctx.beginPath();
        const headSize = 10;
        ctx.moveTo(endX, endY);
        ctx.lineTo(endX - headSize * Math.cos(angle - 0.5), endY - headSize * Math.sin(angle - 0.5));
        ctx.lineTo(endX - headSize * Math.cos(angle + 0.5), endY - headSize * Math.sin(angle + 0.5));
        ctx.closePath();
        ctx.fill();
        
        ctx.shadowBlur = 0;
      }
    }
    
    // Request next frame for animations
    if (currentTrajectory || suggestedAction) {
      const id = requestAnimationFrame(drawCanvas);
      setAnimationId(id);
    }
  };

  useEffect(() => {
    return () => {
      if (animationId) {
        cancelAnimationFrame(animationId);
      }
    };
  }, [animationId]);

  const addCommand = (v, omega) => {
    setCommands(prev => [...prev, [v, omega]]);
  };

  const simulateTrajectory = async () => {
    if (commands.length === 0) return;
    
    setIsSimulating(true);
    try {
      const response = await fetch(`${API_BASE}/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commands })
      });
      
      if (!response.ok) {
        throw new Error('Simulation failed');
      }
      
      const data = await response.json();
      setCurrentTrajectory(data);
      setCommands([]);
      setSuggestedAction(null);
      setNeighbors([]);
      await fetchMemories();
    } catch (error) {
      console.error('Simulation error:', error);
      alert('Simulation failed. Make sure the backend is running on localhost:8000');
    } finally {
      setIsSimulating(false);
    }
  };

  const queryQdrant = async () => {
    if (!currentTrajectory) return;
    
    setIsQuerying(true);
    try {
      // Use empty sensor_seq for now, would be populated with real LIDAR data
      const response = await fetch(`${API_BASE}/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sensor_seq: [],
          action_seq: commands.length > 0 ? commands : (currentTrajectory.action_seq || [])
        })
      });
      
      if (!response.ok) {
        throw new Error('Query failed');
      }
      
      const data = await response.json();
      setSuggestedAction(data.suggested_action);
      setNeighbors(data.neighbors || []);
    } catch (error) {
      console.error('Query error:', error);
      alert('Query failed. Make sure the backend is running.');
    } finally {
      setIsQuerying(false);
    }
  };

  const fetchMemories = async () => {
    try {
      const response = await fetch(`${API_BASE}/trajectories`);
      if (!response.ok) return;
      
      const data = await response.json();
      setMemories(data.trajectories || []);
    } catch (error) {
      console.error('Fetch memories error:', error);
    }
  };

  const reset = () => {
    setCommands([]);
    setCurrentTrajectory(null);
    setSuggestedAction(null);
    setNeighbors([]);
  };

  const executeCommand = (command) => {
    setCommands([command]);
    setTimeout(simulateTrajectory, 100);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-black text-white p-6">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-8">
          <h1 className="text-5xl font-bold bg-gradient-to-r from-blue-400 via-cyan-300 to-purple-400 bg-clip-text text-transparent mb-4">
            🤖 Embodied Robotics Intuition Bank
          </h1>
          <p className="text-xl text-gray-300 mb-2">AI-powered trajectory memory and reflex suggestion system</p>
          <p className="text-sm text-gray-400">Store sensor-action trajectories as vectors • Query for safe fallback maneuvers</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Canvas Area */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-gray-800/30 rounded-xl p-6 backdrop-blur-sm border border-gray-700/50 shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-cyan-300">Simulation Environment</h3>
                <div className="text-sm text-gray-400">10m × 10m Box World</div>
              </div>
              
              <canvas
                ref={canvasRef}
                width={CANVAS_WIDTH}
                height={CANVAS_HEIGHT}
                className="border border-gray-600/50 rounded-lg bg-gradient-to-br from-gray-900 to-gray-800 w-full max-w-full shadow-inner"
                style={{ aspectRatio: '1' }}
              />
            </div>

            {/* Status Display */}
            {currentTrajectory && (
              <div className="bg-gray-800/30 rounded-xl p-4 backdrop-blur-sm border border-gray-700/50">
                <div className="flex items-center justify-between">
                  <div className={`px-4 py-2 rounded-full text-sm font-bold flex items-center gap-2 ${
                    currentTrajectory.outcome === 'safe' ? 'bg-green-500/20 text-green-300 border border-green-400/30' :
                    currentTrajectory.outcome === 'unsafe' ? 'bg-red-500/20 text-red-300 border border-red-400/30' :
                    'bg-orange-500/20 text-orange-300 border border-orange-400/30'
                  }`}>
                    {currentTrajectory.outcome === 'safe' ? '✅' : 
                     currentTrajectory.outcome === 'unsafe' ? '⚠️' : '🚧'}
                    {currentTrajectory.outcome.toUpperCase()}
                  </div>
                  <div className="text-gray-300 flex items-center gap-4">
                    <span>Min Distance: <span className="font-mono text-cyan-300">{currentTrajectory.min_dist?.toFixed(2)}m</span></span>
                    {currentTrajectory.collision && <span className="text-red-400 font-semibold">COLLISION</span>}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Control Panel */}
          <div className="space-y-6">
            {/* Robot Controls */}
            <div className="bg-gray-800/30 rounded-xl p-6 backdrop-blur-sm border border-gray-700/50 shadow-xl">
              <h3 className="text-xl font-semibold mb-4 text-cyan-300 flex items-center gap-2">
                <Zap className="text-yellow-400" size={20} />
                Robot Controls
              </h3>
              
              <div className="grid grid-cols-3 gap-3 mb-6">
                <div></div>
                <button
                  onClick={() => addCommand(1.0, 0.0)}
                  className="p-4 bg-blue-600/20 hover:bg-blue-600/40 border border-blue-400/30 rounded-xl transition-all duration-200 flex items-center justify-center hover-glow group"
                >
                  <ArrowUp size={24} className="group-hover:scale-110 transition-transform" />
                </button>
                <div></div>
                
                <button
                  onClick={() => addCommand(0.5, 1.0)}
                  className="p-4 bg-blue-600/20 hover:bg-blue-600/40 border border-blue-400/30 rounded-xl transition-all duration-200 flex items-center justify-center hover-glow group"
                >
                  <ArrowLeft size={24} className="group-hover:scale-110 transition-transform" />
                </button>
                <button
                  onClick={() => addCommand(0.0, 0.0)}
                  className="p-4 bg-gray-600/20 hover:bg-gray-600/40 border border-gray-400/30 rounded-xl transition-all duration-200 text-sm font-semibold"
                >
                  STOP
                </button>
                <button
                  onClick={() => addCommand(0.5, -1.0)}
                  className="p-4 bg-blue-600/20 hover:bg-blue-600/40 border border-blue-400/30 rounded-xl transition-all duration-200 flex items-center justify-center hover-glow group"
                >
                  <ArrowRight size={24} className="group-hover:scale-110 transition-transform" />
                </button>
                
                <div></div>
                <button
                  onClick={() => addCommand(-0.5, 0.0)}
                  className="p-4 bg-blue-600/20 hover:bg-blue-600/40 border border-blue-400/30 rounded-xl transition-all duration-200 flex items-center justify-center hover-glow group"
                >
                  <ArrowDown size={24} className="group-hover:scale-110 transition-transform" />
                </button>
                <div></div>
              </div>

              <div className="space-y-3">
                <div className="text-sm text-gray-400 bg-gray-700/30 rounded-lg p-2 text-center">
                  Commands queued: <span className="font-bold text-cyan-300">{commands.length}</span>
                </div>
                
                <button
                  onClick={simulateTrajectory}
                  disabled={commands.length === 0 || isSimulating}
                  className="w-full p-4 bg-gradient-to-r from-green-600/20 to-blue-600/20 hover:from-green-600/40 hover:to-blue-600/40 border border-green-400/30 rounded-xl transition-all duration-200 flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed hover-glow font-semibold"
                >
                  <Play size={20} />
                  {isSimulating ? 'Simulating...' : 'Play Trajectory'}
                </button>

                <button
                  onClick={queryQdrant}
                  disabled={!currentTrajectory || isQuerying}
                  className="w-full p-4 bg-gradient-to-r from-cyan-600/20 to-purple-600/20 hover:from-cyan-600/40 hover:to-purple-600/40 border border-cyan-400/30 rounded-xl transition-all duration-200 flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed hover-glow font-semibold"
                >
                  <Brain size={20} />
                  {isQuerying ? 'Querying...' : 'Query Memory'}
                </button>

                <button
                  onClick={reset}
                  className="w-full p-3 bg-gray-600/20 hover:bg-gray-600/40 border border-gray-400/30 rounded-xl transition-all duration-200 flex items-center justify-center gap-2 hover-glow"
                >
                  <RotateCcw size={18} />
                  Reset
                </button>
              </div>
            </div>

            {/* AI Suggestion Panel */}
            {suggestedAction && (
              <div className="bg-gradient-to-r from-cyan-900/30 to-blue-900/30 rounded-xl p-4 backdrop-blur-sm border border-cyan-400/30 glow-animation">
                <h4 className="font-bold text-cyan-300 mb-3 flex items-center gap-2">
                  🧠 AI Safety Suggestion
                </h4>
                <div className="text-sm text-gray-300 space-y-1 mb-3">
                  <div className="flex justify-between">
                    <span>Velocity:</span>
                    <span className="font-mono text-cyan-300">{suggestedAction[0].toFixed(3)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Angular:</span>
                    <span className="font-mono text-cyan-300">{suggestedAction[1].toFixed(3)}</span>
                  </div>
                </div>
                <button
                  onClick={() => executeCommand(suggestedAction)}
                  className="w-full p-3 bg-cyan-600/20 hover:bg-cyan-600/40 border border-cyan-400/30 rounded-lg text-sm transition-all duration-200 hover-glow font-semibold"
                >
                  ⚡ Execute Suggestion
                </button>
              </div>
            )}

            {/* Similar Trajectories */}
            {neighbors.length > 0 && (
              <div className="bg-gray-800/30 rounded-xl p-4 backdrop-blur-sm border border-gray-700/50">
                <h4 className="font-semibold text-cyan-300 mb-3">Similar Memories</h4>
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {neighbors.map((neighbor, idx) => (
                    <div
                      key={neighbor.traj_id}
                      className={`p-2 rounded-lg text-xs border ${
                        neighbor.outcome === 'safe' ? 'bg-green-900/20 border-green-400/30' :
                        neighbor.outcome === 'unsafe' ? 'bg-red-900/20 border-red-400/30' :
                        'bg-orange-900/20 border-orange-400/30'
                      }`}
                    >
                      <div className="flex justify-between items-center">
                        <span className={`font-semibold ${
                          neighbor.outcome === 'safe' ? 'text-green-300' :
                          neighbor.outcome === 'unsafe' ? 'text-red-300' :
                          'text-orange-300'
                        }`}>
                          {neighbor.outcome.toUpperCase()}
                        </span>
                        <span className="text-gray-400">
                          {(neighbor.score * 100).toFixed(1)}% similar
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Memory Panel */}
        <div className="mt-8">
          <div className="bg-gray-800/30 rounded-xl p-6 backdrop-blur-sm border border-gray-700/50 shadow-xl">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-2xl font-semibold text-cyan-300 flex items-center gap-3">
                🧠 Robot Memory Bank
                <span className="text-lg text-gray-400">({memories.length} trajectories stored)</span>
              </h3>
              <button
                onClick={fetchMemories}
                className="px-4 py-2 bg-blue-600/20 hover:bg-blue-600/40 border border-blue-400/30 rounded-lg text-sm transition-all duration-200"
              >
                Refresh
              </button>
            </div>
            
            {memories.length === 0 ? (
              <div className="text-center py-8 text-gray-400">
                <p className="text-lg">No memories stored yet</p>
                <p className="text-sm">Start by creating some trajectories!</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-4 max-h-80 overflow-y-auto">
                {memories.map((memory) => (
                  <div
                    key={memory.traj_id}
                    className={`p-3 rounded-xl border cursor-pointer transition-all duration-200 hover:scale-105 hover-glow ${
                      memory.outcome === 'safe' ? 'bg-green-900/20 border-green-400/30 hover:bg-green-900/30' :
                      memory.outcome === 'unsafe' ? 'bg-red-900/20 border-red-400/30 hover:bg-red-900/30' :
                      'bg-orange-900/20 border-orange-400/30 hover:bg-orange-900/30'
                    }`}
                    onClick={() => setCurrentTrajectory(memory)}
                  >
                    <div className={`text-xs font-bold mb-2 ${
                      memory.outcome === 'safe' ? 'text-green-300' :
                      memory.outcome === 'unsafe' ? 'text-red-300' :
                      'text-orange-300'
                    }`}>
                      {memory.outcome === 'safe' ? '✅' : 
                       memory.outcome === 'unsafe' ? '⚠️' : '🚧'} {memory.outcome.toUpperCase()}
                    </div>
                    <div className="text-xs text-gray-400">
                      Dist: <span className="font-mono">{memory.min_dist?.toFixed(2)}m</span>
                    </div>
                    {memory.collision && (
                      <div className="text-xs text-red-400 font-semibold mt-1">
                        COLLISION
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default RoboticsIntuitionBank;