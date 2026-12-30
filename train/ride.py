"""训练环境的 Python 端。只要 numpy 和 node，先在仓库里跑一次 pnpm build:train。

    road = Ride(procs=20, n=16, level="hell")
    now = road.first()
    now = road.step(foes)          # foes: [路, 2, 2]，每个对手 [act, gas]

自己跑一遍看看通不通、有多快：python train/ride.py [进程数]
"""

import json
import pathlib
import shutil
import subprocess
import sys
import time

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent.parent


class Ride:
    """procs 个进程，每个开 n 条路，一共 procs * n 条，一起走。"""

    def __init__(self, procs=4, n=16, seed=1, node=None, **cfg):
        node = node or shutil.which("node")
        serve = HERE / "dist-train" / "serve.mjs"
        if not node:
            raise RuntimeError("找不到 node")
        if not serve.exists():
            raise RuntimeError("先跑 pnpm build:train")
        self.procs, self.n, self.size = procs, n, procs * n
        self.kids = [
            subprocess.Popen(
                # 每个进程的路错开，别练成同一条
                [node, str(serve), json.dumps({"n": n, "seed": seed + k * 50_000_017, **cfg})],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
            )
            for k in range(procs)
        ]
        specs = [json.loads(self._line(kid)) for kid in self.kids]
        self.spec = s = specs[0]
        self.acts, self.sees, self.parts = s["acts"], s["sees"], s["parts"]
        self.road, self.gains, self.stats = s["road"], s["gains"], s["stats"]
        self.takes, self.gives, self.slots = s["takes"], s["gives"], s["slots"]

    @staticmethod
    def _line(kid):
        line = kid.stdout.readline()
        if not line:
            raise RuntimeError("训练进程没起来，看上面的报错")
        return line

    def _read(self):
        want = self.n * self.gives * 4
        rows = []
        for kid in self.kids:
            raw = kid.stdout.read(want)
            if len(raw) != want:
                raise RuntimeError("训练进程中途退出了，看上面的报错")
            rows.append(np.frombuffer(raw, "<f4").reshape(self.n, self.gives))
        a = np.concatenate(rows)
        s, p = len(self.sees), len(self.parts)
        cut = self.slots * (s + 2 + p)
        foe = a[:, :cut].reshape(self.size, self.slots, s + 2 + p)
        r, g = len(self.road), len(self.gains)
        return {
            "see": foe[..., :s],  # 对手看见的
            "on": foe[..., s] > 0,  # 这个位置现在有没有对手，没有就别拿来练
            "done": foe[..., s + 1] > 0,  # 上一步里这个对手比完了
            "parts": foe[..., s + 2 :],  # 上一步发生了什么
            "road": a[:, cut : cut + r],  # 玩家看见的
            "gains": a[:, cut + r : cut + r + g],
            "over": a[:, cut + r + g] > 0,  # 这一步里有一局结束
            "stats": a[:, cut + r + g + 1 :],  # 那一局的成绩，over 为真才有
        }

    def first(self):
        """开头看一眼。只能叫一次，要在第一次 step 之前。"""
        return self._read()

    def step(self, foes, you=None):
        """foes: [路, 2, 2] 的 [act, gas]；you: [路, 4] 的 [转向, 油门, 氮气, 漂移]，player="agent" 时才用。"""
        out = np.zeros((self.size, self.takes), np.int8)
        out[:, : self.slots * 2] = np.asarray(foes).reshape(self.size, -1)
        if you is not None:
            out[:, self.slots * 2 :] = you
        for k, kid in enumerate(self.kids):
            kid.stdin.write(out[k * self.n : (k + 1) * self.n].tobytes())
            kid.stdin.flush()
        return self._read()

    def close(self):
        for kid in self.kids:
            kid.stdin.close()
        for kid in self.kids:
            kid.wait(10)
            kid.stdout.close()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()


def save_brain(path, layers, temperature=0.0, name=""):
    """layers: [(w, b), ...]，w 是 [输出, 输入]，和 torch.nn.Linear 的 weight 一样。中间层用 tanh，最后一层不用。"""
    rows = []
    for w, b in layers:
        w, b = np.asarray(w, np.float64), np.asarray(b, np.float64)
        rows.append(
            {
                "inputs": w.shape[1],
                "outputs": w.shape[0],
                "w": [round(float(x), 6) for x in w.ravel()],
                "b": [round(float(x), 6) for x in b],
            }
        )
    file = {"format": "ride-brain", "version": 1, "name": name, "temperature": temperature, "layers": rows}
    pathlib.Path(path).write_text(json.dumps(file), "utf8")


def main():
    rng = np.random.default_rng(1)
    procs = int(sys.argv[1]) if len(sys.argv) > 1 else 2
    with Ride(procs=procs, n=32, armor=6) as road:
        now = road.first()
        t0, steps, seen, over = time.time(), 400, 0, 0
        parts = np.zeros(len(road.parts))
        for _ in range(steps):
            foes = np.stack(
                [rng.integers(0, len(road.acts), (road.size, 2)), rng.integers(0, 2, (road.size, 2))], -1
            )
            seen += int(now["on"].sum())
            now = road.step(foes)
            assert np.isfinite(now["see"]).all() and np.abs(now["see"]).max() <= 3
            parts += now["parts"].sum((0, 1))
            over += int(now["over"].sum())
        sec = time.time() - t0
        print(f"{road.size} 条路，{seen} 次决定，{sec:.1f} 秒，每秒 {seen / sec:.0f} 次；跑完 {over} 局")
        print({k: round(float(v), 1) for k, v in zip(road.parts, parts)})
        sizes = [len(road.sees), 64, 64, len(road.acts) + 2]
        layers = [(rng.normal(0, 0.3, (o, i)), np.zeros(o)) for i, o in zip(sizes, sizes[1:])]
        save_brain("random-brain.json", layers, 0.5, "乱选的，只用来试通不通")
        print("存了 random-brain.json")


if __name__ == "__main__":
    main()
