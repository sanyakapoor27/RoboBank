import React, { useState, useEffect, useRef } from 'react';
import { Play, RotateCcw, Search, ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';

const API_BASE = 'http://localhost:8000';

const RoboticsIntuitionBank = () => {
  const canvasRef = useRef(null);
  const [commands, setCommands] = useState([]);
  const [currentTrajectory, setCurrentTrajectory] = useState(null);
  const [memories, setMemories] = useState([]);
  const [suggestedAction, setSuggestedAction] = useState(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isQuerying, setIsQuerying] = useState(false);
  const [robotState, setRobotState] = useState({ x: 1, y: 1, theta: 0 });

  // Canvas dimensions and scale
  const CANVAS_WIDTH = 600;
  const CANVAS_HEIGHT = 600;
  const WORLD_WIDTH = 10;
  const WORLD_HEIGHT = 10;
  const SCALE = CANVAS_WIDTH / WORLD_WIDTH;

  useEffect(() => {
    drawCanvas();
    fetchMemories();
  }, [currentTrajectory, memories]);

  const drawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    
    // Clear canvas with dark background
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    
    // Draw grid
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1;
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
    
    // Draw obstacles
    ctx.fillStyle = '#666';
    ctx.fillRect(4 * SCALE, 4 * SCALE, 2 * SCALE, 2 * SCALE);
    
    // Draw current trajectory
    if (currentTrajectory && currentTrajectory.trajectory_path) {
      const path = currentTrajectory.trajectory_path;
      if (path.length > 1) {
        ctx.strokeStyle = currentTrajectory.outcome === 'safe' ? '#00ff88' : 
                         currentTrajectory.outcome === 'unsafe' ? '#ff4444' : '#ffaa00';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(path[0][0] * SCALE, path[0][1] * SCALE);
        for (let i = 1; i < path.length; i++) {
          ctx.lineTo(path[i][0] * SCALE, path[i][1] * SCALE);
        }
        ctx.stroke();
        
        // Draw robot at final position
        const finalPos = path[path.length - 1];
        ctx.fillStyle = currentTrajectory.outcome === 'safe' ? '#00ff88' : 
                       currentTrajectory.outcome === 'unsafe' ? '#ff4444' : '#ffaa00';
        ctx.beginPath();
        ctx.arc(finalPos[0] * SCALE, finalPos[1] * SCALE, 8, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    
    // Draw suggested action arrow
    if (suggestedAction && currentTrajectory) {
      const path = currentTrajectory.trajectory_path;
      if (path && path.length > 0) {
        const lastPos = path[path.length - 1];
        const [v, omega] = suggestedAction;
        
        ctx.strokeStyle = '#00ccff';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(lastPos[0] * SCALE, lastPos[1] * SCALE);
        
        // Simple arrow representation
        const arrowLen = v * 20;
        const endX = lastPos[0] * SCALE + arrowLen * Math.cos(omega);
        const endY = lastPos[1] * SCALE + arrowLen * Math.sin(omega);
        ctx.lineTo(endX, endY);
        ctx.stroke();
        
        // Glow effect
        ctx.shadowColor = '#00ccff';
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
    }
  };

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
      
      const data = await response.json();
      setCurrentTrajectory(data);
      setCommands([]);
      fetchMemories(); // Refresh memories
    } catch (error) {
      console.error('Simulation error:', error);
    } finally {
      setIsSimulating(false);
    }
  };

  const queryQdrant = async () => {
    if (!currentTrajectory) return;
    
    setIsQuerying(true);
    try {
      const response = await fetch(`${API_BASE}/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sensor_seq: [], //will be populated
          action_seq: currentTrajectory.action_seq || []
        })
      });
      
      const data = await response.json();
      setSuggestedAction(data.suggested_action);
    } catch (error) {
      console.error('Query error:', error);
    } finally {
      setIsQuerying(false);
    }
  };

  const fetchMemories = async () => {
    try {
      const response = await fetch(`${API_BASE}/trajectories`);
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
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-black text-white p-6">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold bg-gradient-to-r from-blue-400 to-cyan-300 bg-clip-text text-transparent mb-2">
            Embodied Robotics Intuition Bank
          </h1>
          <p className="text-gray-300">AI-powered trajectory memory and reflex suggestion system</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Canvas Area */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-gray-800/50 rounded-xl p-4 backdrop-blur-sm border border-gray-700">
              <canvas
                ref={canvasRef}
                width={CANVAS_WIDTH}
                height={CANVAS_HEIGHT}
                className="border border-gray-600 rounded-lg bg-gray-900 w-full max-w-full"
                style={{ aspectRatio: '1' }}
              />
            </div>

            {/* Status Display */}
            {currentTrajectory && (
              <div className="bg-gray-800/50 rounded-xl p-4 backdrop-blur-sm border border-gray-700">
                <div className="flex items-center justify-between">
                  <div className={`px-3 py-1 rounded-full text-sm font-medium ${
                    currentTrajectory.outcome === 'safe' ? 'bg-green-500/20 text-green-300' :
                    currentTrajectory.outcome === 'unsafe' ? 'bg-red-500/20 text-red-300' :
                    'bg-orange-500/20 text-orange-300'
                  }`}>
                    {currentTrajectory.outcome.toUpperCase()}
                  </div>
                  <div className="text-gray-300">
                    Min Distance: {currentTrajectory.min_dist?.toFixed(2)}m
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Control Panel */}
          <div className="space-y-6">
            {/* Robot Controls */}
            <div className="bg-gray-800/50 rounded-xl p-6 backdrop-blur-sm border border-gray-700">
              <h3 className="text-xl font-semibold mb-4 text-cyan-300">Robot Controls</h3>
              
              <div className="grid grid-cols-3 gap-3 mb-4">
                <div></div>
                <button
                  onClick={() => addCommand(1.0, 0.0)}
                  className="p-3 bg-blue-600/20 hover:bg-blue-600/40 border border-blue-400/30 rounded-lg transition-all duration-200 flex items-center justify-center"
                >
                  <ArrowUp size={20} />
                </button>
                <div></div>
                
                <button
                  onClick={() => addCommand(0.5, 1.0)}
                  className="p-3 bg-blue-600/20 hover:bg-blue-600/40 border border-blue-400/30 rounded-lg transition-all duration-200 flex items-center justify-center"
                >
                  <ArrowLeft size={20} />
                </button>
                <button
                  onClick={() => addCommand(0.0, 0.0)}
                  className="p-3 bg-gray-600/20 hover:bg-gray-600/40 border border-gray-400/30 rounded-lg transition-all duration-200 text-sm"
                >
                  STOP
                </button>
                <button
                  onClick={() => addCommand(0.5, -1.0)}
                  className="p-3 bg-blue-600/20 hover:bg-blue-600/40 border border-blue-400/30 rounded-lg transition-all duration-200 flex items-center justify-center"
                >
                  <ArrowRight size={20} />
                </button>
                
                <div></div>
                <button
                  onClick={() => addCommand(-0.5, 0.0)}
                  className="p-3 bg-blue-600/20 hover:bg-blue-600/40 border border-blue-400/30 rounded-lg transition-all duration-200 flex items-center justify-center"
                >
                  <ArrowDown size={20} />
                </button>
                <div></div>
              </div>

              <div className="space-y-3">
                <div className="text-sm text-gray-400">
                  Commands queued: {commands.length}
                </div>
                
                <button
                  onClick={simulateTrajectory}
                  disabled={commands.length === 0 || isSimulating}
                  className="w-full p-3 bg-gradient-to-r from-green-600/20 to-blue-600/20 hover:from-green-600/40 hover:to-blue-600/40 border border-green-400/30 rounded-lg transition-all duration-200 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Play size={18} />
                  {isSimulating ? 'Simulating...' : 'Play Trajectory'}
                </button>

                <button
                  onClick={queryQdrant}
                  disabled={!currentTrajectory || isQuerying}
                  className="w-full p-3 bg-gradient-to-r from-cyan-600/20 to-purple-600/20 hover:from-cyan-600/40 hover:to-purple-600/40 border border-cyan-400/30 rounded-lg transition-all duration-200 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Search size={18} />
                  {isQuerying ? 'Querying...' : 'Query Memory'}
                </button>

                <button
                  onClick={reset}
                  className="w-full p-3 bg-gray-600/20 hover:bg-gray-600/40 border border-gray-400/30 rounded-lg transition-all duration-200 flex items-center justify-center gap-2"
                >
                  <RotateCcw size={18} />
                  Reset
                </button>
              </div>
            </div>

            {/* Suggested Action */}
            {suggestedAction && (
              <div className="bg-gradient-to-r from-cyan-900/30 to-blue-900/30 rounded-xl p-4 backdrop-blur-sm border border-cyan-400/30">
                <h4 className="font-semibold text-cyan-300 mb-2">AI Suggestion</h4>
                <div className="text-sm text-gray-300">
                  <div>Velocity: {suggestedAction[0].toFixed(2)}</div>
                  <div>Angular: {suggestedAction[1].toFixed(2)}</div>
                </div>
                <button
                  onClick={() => {
                    setCommands([suggestedAction]);
                    simulateTrajectory();
                  }}
                  className="w-full mt-3 p-2 bg-cyan-600/20 hover:bg-cyan-600/40 border border-cyan-400/30 rounded text-sm transition-all duration-200"
                >
                  Execute Suggestion
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Memory Panel */}
        <div className="mt-8">
          <div className="bg-gray-800/50 rounded-xl p-6 backdrop-blur-sm border border-gray-700">
            <h3 className="text-xl font-semibold mb-4 text-cyan-300">Robot Memory ({memories.length} trajectories)</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 max-h-60 overflow-y-auto">
              {memories.map((memory) => (
                <div
                  key={memory.traj_id}
                  className={`p-3 rounded-lg border cursor-pointer transition-all duration-200 hover:scale-105 ${
                    memory.outcome === 'safe' ? 'bg-green-900/20 border-green-400/30' :
                    memory.outcome === 'unsafe' ? 'bg-red-900/20 border-red-400/30' :
                    'bg-orange-900/20 border-orange-400/30'
                  }`}
                  onClick={() => setCurrentTrajectory(memory)}
                >
                  <div className={`text-xs font-medium mb-1 ${
                    memory.outcome === 'safe' ? 'text-green-300' :
                    memory.outcome === 'unsafe' ? 'text-red-300' :
                    'text-orange-300'
                  }`}>
                    {memory.outcome.toUpperCase()}
                  </div>
                  <div className="text-xs text-gray-400">
                    Dist: {memory.min_dist?.toFixed(2)}m
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RoboticsIntuitionBank;