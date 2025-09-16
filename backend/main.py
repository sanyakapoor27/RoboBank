from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
import json
import math
from pathlib import Path
import random
import uuid
import numpy as np
import os
from dotenv import load_dotenv
from qdrant_client import QdrantClient
from qdrant_client.http.models import VectorParams, Distance, SearchRequest

env_path = Path(__file__).parent / ".env"
load_dotenv(dotenv_path=env_path)

app = FastAPI(title="Robotics Intuition Bank API")

# CORS middleware for React frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Pydantic models
class Command(BaseModel):
    v: float  # velocity
    omega: float  # angular velocity

class SimulateRequest(BaseModel):
    commands: List[List[float]]

class QueryRequest(BaseModel):
    sensor_seq: List[List[float]]
    action_seq: List[List[float]]

# Environment and Robot classes
class BoxWorld:
    def __init__(self, width=10.0, height=10.0, obstacles=None):
        self.width = width
        self.height = height
        self.obstacles = obstacles or [
            (4, 4, 6, 6)  # xmin, ymin, xmax, ymax
        ]

    def collides(self, x, y):
        if x < 0 or x > self.width or y < 0 or y > self.height:
            return True
        for (xmin, ymin, xmax, ymax) in self.obstacles:
            if xmin <= x <= xmax and ymin <= y <= ymax:
                return True
        return False

    def min_dist(self, x, y):
        dists = [x, self.width - x, y, self.height - y]
        for (xmin, ymin, xmax, ymax) in self.obstacles:
            dx = max(xmin - x, 0, x - xmax)
            dy = max(ymin - y, 0, y - ymax)
            dists.append(math.sqrt(dx*dx + dy*dy))
        return min(dists)

class Robot:
    def __init__(self, x=1.0, y=1.0, theta=0.0):
        self.x = x
        self.y = y
        self.theta = theta
        self.path = [(x, y)]  # Track path for visualization

    def step(self, v, omega, dt=0.1):
        self.theta += omega * dt
        self.x += v * math.cos(self.theta) * dt
        self.y += v * math.sin(self.theta) * dt
        self.path.append((self.x, self.y))

    def lidar(self, env, n_rays=16, max_range=5.0, fov=math.pi):
        readings = []
        for i in range(n_rays):
            angle = self.theta + (i - (n_rays-1)/2) * (fov / (n_rays-1))
            dist = max_range
            for r in np.linspace(0, max_range, int(max_range/0.05)):
                px = self.x + r * math.cos(angle)
                py = self.y + r * math.sin(angle)
                if env.collides(px, py):
                    dist = r
                    break
            readings.append(dist)
        return readings

# Initialize environment and Qdrant client
env = BoxWorld()

# Qdrant client setup
qdrant_client = QdrantClient(
    url=os.getenv('QDRANT_URL'),
    api_key=os.getenv('QDRANT_API')
)

COLLECTION_NAME = "robo"

def embed_trajectory(sensor_seq, action_seq, max_steps=5, n_rays=16):
    """Embed trajectory into vector"""
    # Pad sensor_seq
    padded_sensors = sensor_seq.copy()
    while len(padded_sensors) < max_steps:
        padded_sensors.append([0.0] * n_rays)
    
    # Pad action_seq
    padded_actions = action_seq.copy()
    while len(padded_actions) < max_steps:
        padded_actions.append([0.0, 0.0])
    
    vec = np.array(padded_sensors).flatten().tolist()
    vec += np.array(padded_actions).flatten().tolist()
    arr = np.array(vec, dtype=np.float32)
    norm = np.linalg.norm(arr) + 1e-9
    return (arr / norm).tolist()

def simulate_trajectory_with_commands(commands, dt=0.1):
    """Simulate robot with given commands"""
    robot = Robot(
        x=random.uniform(1, env.width-1),
        y=random.uniform(1, env.height-1),
        theta=random.uniform(-math.pi, math.pi)
    )
    
    sensor_seq = []
    action_seq = []
    min_dist = float("inf")
    collision = False
    
    for command in commands:
        v, omega = command
        action_seq.append([v, omega])
        
        robot.step(v, omega, dt)
        sensors = robot.lidar(env)
        sensor_seq.append(sensors)
        
        d = env.min_dist(robot.x, robot.y)
        min_dist = min(min_dist, d)
        if env.collides(robot.x, robot.y):
            collision = True
            break
    
    # Label outcome
    if collision:
        outcome = "unsafe"
    elif min_dist < 0.25:
        outcome = "near_miss"
    else:
        outcome = "safe"
    
    return {
        "traj_id": str(uuid.uuid4()),
        "sensor_seq": sensor_seq,
        "action_seq": action_seq,
        "final_state": {"x": robot.x, "y": robot.y, "theta": robot.theta},
        "trajectory_path": robot.path,
        "min_dist": min_dist,
        "collision": collision,
        "outcome": outcome
    }

# Ensure collection exists
@app.on_event("startup")
async def startup_event():
    dim = 90  # 5 steps * 16 rays + 5 steps * 2 actions = 80 + 10 = 90
    
    if qdrant_client.collection_exists(COLLECTION_NAME):
        info = qdrant_client.get_collection(COLLECTION_NAME)
        existing_dim = info.config.params.vectors.size
        if existing_dim != dim:
            qdrant_client.delete_collection(collection_name=COLLECTION_NAME)
            qdrant_client.create_collection(
                collection_name=COLLECTION_NAME,
                vectors_config=VectorParams(size=dim, distance=Distance.COSINE)
            )
    else:
        qdrant_client.create_collection(
            collection_name=COLLECTION_NAME,
            vectors_config=VectorParams(size=dim, distance=Distance.COSINE)
        )

# API Endpoints
@app.post("/simulate")
async def simulate(request: SimulateRequest):
    """Simulate robot trajectory with given commands"""
    try:
        traj = simulate_trajectory_with_commands(request.commands)
        
        # Embed and store in Qdrant
        vector = embed_trajectory(traj["sensor_seq"], traj["action_seq"])
        
        point = {
            "id": traj["traj_id"],
            "vector": vector,
            "payload": {
                "outcome": traj["outcome"],
                "collision": traj["collision"],
                "min_dist": traj["min_dist"],
                "action_seq": traj["action_seq"],
                "sensor_seq": traj["sensor_seq"],
                "trajectory_path": traj["trajectory_path"]
            }
        }
        
        qdrant_client.upsert(collection_name=COLLECTION_NAME, points=[point])
        
        return {
            "outcome": traj["outcome"],
            "trajectory_path": traj["trajectory_path"],
            "traj_id": traj["traj_id"],
            "min_dist": traj["min_dist"],
            "collision": traj["collision"],
            "final_state": traj["final_state"]
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/query")
async def query_similar(request: QueryRequest):
    """Query similar trajectories and suggest actions"""
    try:
        # Embed the query trajectory
        query_vector = embed_trajectory(request.sensor_seq, request.action_seq)
        
        # Search for similar trajectories
        search_result = qdrant_client.search(
            collection_name=COLLECTION_NAME,
            query_vector=query_vector,
            limit=3
        )
        
        neighbors = []
        suggested_action = [0.0, 0.0]  # default
        
        for hit in search_result:
            neighbor = {
                "traj_id": hit.id,
                "outcome": hit.payload["outcome"],
                "action_seq": hit.payload["action_seq"],
                "score": float(hit.score),
                "min_dist": hit.payload.get("min_dist", 0)
            }
            neighbors.append(neighbor)
        
        # Suggest action from safest neighbor
        safe_neighbors = [n for n in neighbors if n["outcome"] == "safe"]
        if safe_neighbors:
            best_neighbor = max(safe_neighbors, key=lambda x: x["score"])
            if best_neighbor["action_seq"]:
                suggested_action = best_neighbor["action_seq"][0]
        elif neighbors:  # fallback to best available
            suggested_action = neighbors[0]["action_seq"][0] if neighbors[0]["action_seq"] else [0.0, 0.0]
        
        return {
            "neighbors": neighbors,
            "suggested_action": suggested_action
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/trajectories")
async def get_trajectories():
    """Get all stored trajectories"""
    try:
        # Scroll through all points in collection
        points, _ = qdrant_client.scroll(
            collection_name=COLLECTION_NAME,
            limit=100,
            with_payload=True,
            with_vectors=False
        )
        
        trajectories = []
        for point in points:
            traj = {
                "traj_id": point.id,
                "outcome": point.payload["outcome"],
                "min_dist": point.payload.get("min_dist", 0),
                "collision": point.payload.get("collision", False),
                "trajectory_path": point.payload.get("trajectory_path", [])
            }
            trajectories.append(traj)
        
        return {"trajectories": trajectories}
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/")
async def root():
    return {"message": "Robotics Intuition Bank API"}

@app.get("/health")
async def health():
    return {"status": "healthy"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)