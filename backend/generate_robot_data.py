import json
import math
import random
import uuid
import numpy as np
import os
from dotenv import load_dotenv
from qdrant_client import QdrantClient
from qdrant_client.http.models import VectorParams, Distance

load_dotenv()

# a 2d box environment
class BoxWorld:
    def __init__(self, width=10.0, height=10.0, obstacles=None):
        self.width = width
        self.height = height
        self.obstacles = obstacles or [
            (4, 4, 6, 6)  # xmin, ymin, xmax, ymax
        ]

    def collides(self, x, y):
        # check bounds
        if x < 0 or x > self.width or y < 0 or y > self.height:
            return True
        # check obstacles
        for (xmin, ymin, xmax, ymax) in self.obstacles:
            if xmin <= x <= xmax and ymin <= y <= ymax:
                return True
        return False

    def min_dist(self, x, y):
        # distance to nearest obstacle or wall
        dists = [
            x, self.width - x, y, self.height - y
        ]
        for (xmin, ymin, xmax, ymax) in self.obstacles:
            dx = max(xmin - x, 0, x - xmax)
            dy = max(ymin - y, 0, y - ymax)
            dists.append(math.sqrt(dx*dx + dy*dy))
        return min(dists)

# Robot model
class Robot:
    def __init__(self, x=1.0, y=1.0, theta=0.0):
        self.x = x
        self.y = y
        self.theta = theta  # radians

    def step(self, v, omega, dt=0.1):
        """v = forward speed, omega = angular vel"""
        self.theta += omega * dt
        self.x += v * math.cos(self.theta) * dt
        self.y += v * math.sin(self.theta) * dt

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


# Trajectory generator
def generate_trajectory(env, traj_len=5, dt=0.1):
    robot = Robot(
        x=random.uniform(1, env.width-1),
        y=random.uniform(1, env.height-1),
        theta=random.uniform(-math.pi, math.pi)
    )

    sensor_seq = []
    action_seq = []
    min_dist = float("inf")
    collision = False

    for _ in range(traj_len):
        # random actions
        v = random.uniform(0.0, 1.0)
        omega = random.uniform(-1.0, 1.0)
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
        "min_dist": min_dist,
        "collision": collision,
        "outcome": outcome
    }

# Embedding
def embed(traj, max_steps=5, n_rays=16):
    # padded sensor_seq
    sensor_seq = traj["sensor_seq"]
    while len(sensor_seq) < max_steps:
        sensor_seq.append([0.0] * n_rays)

    # padded action_seq
    action_seq = traj["action_seq"]
    while len(action_seq) < max_steps:
        action_seq.append([0.0, 0.0])

    vec = np.array(sensor_seq).flatten().tolist()
    vec += np.array(action_seq).flatten().tolist()
    arr = np.array(vec, dtype=np.float32)
    norm = np.linalg.norm(arr) + 1e-9
    return (arr / norm).tolist()



# Main: generate + upload
def main():
    N = 200  # number of trajectories, can be increased 
    env = BoxWorld()

    dataset = []
    for _ in range(N):
        traj = generate_trajectory(env)
        traj["vector"] = embed(traj)
        dataset.append(traj)

    # Save dataset locally
    with open("robot_trajectories.jsonl", "w") as f:
        for traj in dataset:
            f.write(json.dumps(traj) + "\n")

    client = QdrantClient(
    url="https://b6a6bba2-506a-42fe-b4aa-67b559028773.eu-west-2-0.aws.cloud.qdrant.io:6333", 
    api_key=os.getenv('QDRANT_API'),
    )

    collection = "robo"
    dim = len(dataset[0]["vector"])

    # Create collection if not there is none
    if client.collection_exists(collection):
        info = client.get_collection(collection)
        existing_dim = info.config.params.vectors.size
        if existing_dim != dim:
            client.delete_collection(collection_name=collection)
            client.create_collection(
                collection_name=collection,
                vectors_config=VectorParams(size=dim, distance=Distance.COSINE)
            )
    else:
        client.create_collection(
            collection_name=collection,
            vectors_config=VectorParams(size=dim, distance=Distance.COSINE)
    )

    # Upsert points
    points = []
    for traj in dataset:
        points.append(
            {
                "id": traj["traj_id"],
                "vector": traj["vector"],
                "payload": {
                    "outcome": traj["outcome"],
                    "collision": traj["collision"],
                    "min_dist": traj["min_dist"],
                    "action_seq": traj["action_seq"],
                    "sensor_seq": traj["sensor_seq"],
                }
            }
        )

    client.upsert(collection_name=collection, points=points)
    print(f"Inserted {len(points)} trajectories into Qdrant")


if __name__ == "__main__":
    main()
