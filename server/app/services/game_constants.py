from dataclasses import dataclass


@dataclass(frozen=True)
class Tile:
    val: int
    image_name: str


TILES_DICT = {
    "empty": Tile(0, "white.png"),
    "playable": Tile(1, "white.png"),
    "water": Tile(2, "water.png"),
    "farm": Tile(3, "farm.png"),
    "village": Tile(4, "village.png"),
    "forest": Tile(5, "forest.png"),
    "monster": Tile(6, "monster.png"),
    "mountain": Tile(7, "mountain.png"),
}


RUINS = [(1, 5), (2, 1), (2, 9), (8, 1), (8, 9), (9, 5)]
