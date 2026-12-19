import os, collections, sys
import UnityPy
from UnityPy.helpers.TypeTreeGenerator import TypeTreeGenerator
GAME = os.environ.get("DV_GAME", r"E:\SteamLibrary\steamapps\common\Derail Valley")
DATA = os.path.join(GAME, "DerailValley_Data")

def load(*names):
    env = UnityPy.load(*[os.path.join(DATA, n) for n in names])
    ver = next(iter(env.files.values())).unity_version if env.files else None
    gen = TypeTreeGenerator(ver)
    gen.load_local_game(GAME)
    env.typetree_generator = gen
    return env
