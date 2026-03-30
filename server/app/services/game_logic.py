"""
Game logic service - adapts existing Cartographers game logic for multiplayer.

This module provides game state management, scoring, and card handling
that can be used by the WebSocket game service.
"""
import random
import copy
from dataclasses import dataclass, field
from typing import Callable, Optional

from .scoring_algorithms import (
    score_borderlands, score_wildholds, score_canallake, score_sentinelwood,
    score_greenbough, score_treetower, score_stonevale, score_greengold,
    score_shieldgate, score_greatcity, score_goldengranary, score_shoresideexpanse,
    score_magesvalley, score_thecauldrons, score_thebrokenroad, score_lostbarony
)


# ==============================================================================
# Constants (from original game)
# ==============================================================================

BOARD_SIZE = 11

TILES = {
    "empty": 0,
    "playable": 1,
    "water": 2,
    "farm": 3,
    "village": 4,
    "forest": 5,
    "monster": 6,
    "mountain": 7,
}

TILE_NAMES = {v: k for k, v in TILES.items()}

MOUNTAINS = [(1, 3), (2, 8), (5, 5), (8, 2), (9, 7)]
RUINS = [(1, 5), (2, 1), (2, 9), (8, 1), (8, 9), (9, 5)]


@dataclass
class Season:
    """Represents a season in the game."""
    name: str
    time: int
    edicts: list[str]


SEASONS = [
    Season("Spring", 8, ["A", "B"]),
    Season("Summer", 8, ["B", "C"]),
    Season("Fall", 7, ["C", "D"]),
    Season("Winter", 6, ["D", "A"]),
]


# ==============================================================================
# Scoring Cards
# ==============================================================================

@dataclass
class ScoringCard:
    """Represents a scoring card."""
    name: str
    image_path: str
    category: str
    scoring_function: Callable[[list[list[int]]], int]


SCORING_CARDS = {
    "forest": [
        ScoringCard("Sentinel Wood", "sentinel-wood.jpg", "forest", score_sentinelwood),
        ScoringCard("Greenbough", "greenbough.jpg", "forest", score_greenbough),
        ScoringCard("Treetower", "treetower.jpg", "forest", score_treetower),
        ScoringCard("Stoneside Forest", "stoneside-forest.jpg", "forest", score_stonevale),
    ],
    "village": [
        ScoringCard("Wildholds", "wildholds.jpg", "village", score_wildholds),
        ScoringCard("Greengold Plains", "greengold-plains.jpg", "village", score_greengold),
        ScoringCard("Shieldgate", "shieldgate.jpg", "village", score_shieldgate),
        ScoringCard("Great City", "great-city.jpg", "village", score_greatcity),
    ],
    "land+water": [
        ScoringCard("Canal Lake", "canal-lake.jpg", "land+water", score_canallake),
        ScoringCard("The Golden Granary", "the-golden-granary.jpg", "land+water", score_goldengranary),
        ScoringCard("Shoreside Expanse", "shoreside-expanse.jpg", "land+water", score_shoresideexpanse),
        ScoringCard("Mages Valley", "mages-valley.jpg", "land+water", score_magesvalley),
    ],
    "space": [
        ScoringCard("Borderlands", "borderlands.jpg", "space", score_borderlands),
        ScoringCard("The Cauldrons", "the-cauldrons.jpg", "space", score_thecauldrons),
        ScoringCard("The Broken Road", "the-broken-road.jpg", "space", score_thebrokenroad),
        ScoringCard("Lost Barony", "the-lost-barony.jpg", "space", score_lostbarony),
    ],
}


def select_scoring_cards() -> dict[str, ScoringCard]:
    """Select one random scoring card from each category and assign to edicts."""
    cards = []
    for category in ["forest", "village", "land+water", "space"]:
        cards.append(random.choice(SCORING_CARDS[category]))
    random.shuffle(cards)
    return dict(zip(["A", "B", "C", "D"], cards))


# ==============================================================================
# Explore Cards
# ==============================================================================

@dataclass
class ExploreCard:
    """Represents an explore card."""
    name: str
    image_path: str
    timecost: int
    types: list[str]
    shapes: list[list[tuple[int, int]]]
    coins: list[int]
    ruins_trigger: bool = False
    is_ambush: bool = False
    target_offset: int = 0
    solo_start_corner: Optional[str] = None
    solo_traversal_direction: Optional[str] = None


BASE_EXPLORE_CARDS = [
    ExploreCard("Great River", "great_river.jpg", 1, ["water"],
                [[(0, -1), (0, 0), (0, 1)], [(0, 0), (0, 1), (-1, 1), (1, 0), (1, -1)]], [1, 0]),
    ExploreCard("Farmland", "farmland.jpg", 1, ["farm"],
                [[(0, 0), (0, -1)], [(0, 0), (0, 1), (0, -1), (1, 0), (-1, 0)]], [1, 0]),
    ExploreCard("Hamlet", "hamlet.jpg", 1, ["village"],
                [[(0, 0), (0, -1), (1, 0)], [(-1, 0), (0, 0), (-1, -1), (0, -1), (1, -1)]], [1, 0]),
    ExploreCard("Forgotten Forest", "forgotten_forest.jpg", 1, ["forest"],
                [[(0, 0), (1, 1)], [(0, -1), (0, 0), (1, 0), (1, 1)]], [1, 0]),
    ExploreCard("Hinterland Stream", "hinterland_stream.jpg", 2, ["farm", "water"],
                [[(0, 2), (0, 1), (0, 0), (1, 0), (2, 0)]], [0]),
    ExploreCard("Orchard", "orchard.jpg", 2, ["forest", "farm"],
                [[(-1, 0), (0, 0), (1, 0), (1, 1)]], [0]),
    ExploreCard("Treetop Village", "treetop_village.jpg", 2, ["forest", "village"],
                [[(-2, 0), (-1, 0), (0, 0), (0, -1), (1, -1)]], [0]),
    ExploreCard("Fishing Village", "fishing_village.jpg", 2, ["village", "water"],
                [[(-2, 0), (-1, 0), (0, 0), (1, 0)]], [0]),
    ExploreCard("Rift Lands", "rift_lands.jpg", 0, ["forest", "village", "farm", "water", "monster"],
                [[(0, 0)]], [0]),
    ExploreCard("Ruins 1", "outpost-ruins.png", 0, [], [], [0], ruins_trigger=True),
    ExploreCard("Ruins 2", "outpost-ruins.png", 0, [], [], [0], ruins_trigger=True),
]


AMBUSH_CARDS = [
    ExploreCard(
        "Gnoll Raid",
        "gnoll-raid.png",
        0,
        ["monster"],
        [[(0, 0), (1, 0), (0, 1), (0, 2), (1, 2)]],
        [0],
        is_ambush=True,
        target_offset=1,
        solo_start_corner="top_left",
        solo_traversal_direction="counterclockwise",
    ),
    ExploreCard(
        "Bugbear Assault",
        "bugbear-assault.png",
        0,
        ["monster"],
        [[(0, 0), (2, 0), (0, 1), (2, 1)]],
        [0],
        is_ambush=True,
        target_offset=-1,
        solo_start_corner="top_right",
        solo_traversal_direction="clockwise",
    ),
    ExploreCard(
        "Goblin Attack",
        "goblin-attack.png",
        0,
        ["monster"],
        [[(0, 0), (1, 1), (2, 2)]],
        [0],
        is_ambush=True,
        target_offset=1,
        solo_start_corner="bottom_left",
        solo_traversal_direction="counterclockwise",
    ),
    ExploreCard(
        "Kobold Onslaught",
        "kobold-onslaught.png",
        0,
        ["monster"],
        [[(0, -1), (0, 0), (1, 0), (0, 1)]],
        [0],
        is_ambush=True,
        target_offset=-1,
        solo_start_corner="bottom_right",
        solo_traversal_direction="clockwise",
    ),
]

# Backwards-compatible alias for callers that still import EXPLORE_CARDS.
EXPLORE_CARDS = BASE_EXPLORE_CARDS


def create_explore_deck() -> list[ExploreCard]:
    """Create and shuffle a new explore deck."""
    deck = [copy.deepcopy(card) for card in BASE_EXPLORE_CARDS]
    random.shuffle(deck)
    return deck


def create_ambush_deck() -> list[ExploreCard]:
    """Create and shuffle a new ambush deck."""
    deck = [copy.deepcopy(card) for card in AMBUSH_CARDS]
    random.shuffle(deck)
    return deck


# ==============================================================================
# Board State Management
# ==============================================================================

def create_initial_board() -> list[list[int]]:
    """Create an initial empty board with mountains."""
    board = [[TILES["playable"] for _ in range(BOARD_SIZE)] for _ in range(BOARD_SIZE)]
    for row, col in MOUNTAINS:
        board[row][col] = TILES["mountain"]
    return board


def create_ruins_map() -> list[list[bool]]:
    """Create a map of ruins positions."""
    ruins_map = [[False for _ in range(BOARD_SIZE)] for _ in range(BOARD_SIZE)]
    for row, col in RUINS:
        ruins_map[row][col] = True
    return ruins_map


# ==============================================================================
# Shape Manipulation
# ==============================================================================

def rotate_shape(shape: list[tuple[int, int]], clockwise: bool = True) -> list[tuple[int, int]]:
    """Rotate a shape 90 degrees."""
    if clockwise:
        return [(-pos[1], pos[0]) for pos in shape]
    else:
        return [(pos[1], -pos[0]) for pos in shape]


def flip_shape(shape: list[tuple[int, int]]) -> list[tuple[int, int]]:
    """Flip a shape horizontally."""
    return [(-pos[0], pos[1]) for pos in shape]


def get_shape_variants(shape: list[tuple[int, int]]) -> list[list[tuple[int, int]]]:
    """Get all unique rotations and flips of a shape."""
    variants = []
    seen = set()
    
    current = shape
    for _ in range(4):
        key = tuple(sorted(current))
        if key not in seen:
            seen.add(key)
            variants.append(current)
        current = rotate_shape(current)
    
    flipped = flip_shape(shape)
    for _ in range(4):
        key = tuple(sorted(flipped))
        if key not in seen:
            seen.add(key)
            variants.append(flipped)
        flipped = rotate_shape(flipped)
    
    return variants


def can_place_shape(
    board: list[list[int]],
    shape: list[tuple[int, int]],
    position: tuple[int, int],
    require_ruins: bool = False,
    ruins_map: Optional[list[list[bool]]] = None
) -> bool:
    """Check if a shape can be placed at the given position."""
    col, row = position
    
    # Check bounds
    for rel_col, rel_row in shape:
        abs_col, abs_row = col + rel_col, row + rel_row
        if not (0 <= abs_col < BOARD_SIZE and 0 <= abs_row < BOARD_SIZE):
            return False
        # Check if space is available
        if board[abs_row][abs_col] != TILES["playable"]:
            return False
    
    # Check ruins requirement
    if require_ruins and ruins_map:
        touches_ruins = False
        for rel_col, rel_row in shape:
            abs_col, abs_row = col + rel_col, row + rel_row
            if ruins_map[abs_row][abs_col]:
                touches_ruins = True
                break
        if not touches_ruins:
            return False
    
    return True


def place_shape(
    board: list[list[int]],
    shape: list[tuple[int, int]],
    position: tuple[int, int],
    tile_type: str
) -> list[list[int]]:
    """Place a shape on the board. Returns a new board."""
    new_board = [row[:] for row in board]  # Deep copy
    col, row = position
    tile_value = TILES[tile_type]
    
    for rel_col, rel_row in shape:
        abs_col, abs_row = col + rel_col, row + rel_row
        new_board[abs_row][abs_col] = tile_value
    
    return new_board


def check_mountain_coins(board: list[list[int]], unclaimed_mountains: list[tuple[int, int]]) -> tuple[int, list[tuple[int, int]]]:
    """Check if any mountains are surrounded and award coins. Returns (coins, remaining_mountains)."""
    coins = 0
    remaining = []
    
    for mountain_row, mountain_col in unclaimed_mountains:
        surrounded = True
        for d_row, d_col in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
            nr, nc = mountain_row + d_row, mountain_col + d_col
            if 0 <= nr < BOARD_SIZE and 0 <= nc < BOARD_SIZE:
                if board[nr][nc] in (TILES["empty"], TILES["playable"]):
                    surrounded = False
                    break
            else:
                # Edge counts as not surrounded
                surrounded = False
                break
        
        if surrounded:
            coins += 1
        else:
            remaining.append((mountain_row, mountain_col))
    
    return coins, remaining


def count_monster_penalty(board: list[list[int]]) -> int:
    """Count unique unfilled spaces adjacent to at least one monster."""
    adjacent_empty_spaces: set[tuple[int, int]] = set()
    empty_values = {TILES["empty"], TILES["playable"]}
    monster_value = TILES["monster"]

    for row in range(BOARD_SIZE):
        for col in range(BOARD_SIZE):
            if board[row][col] != monster_value:
                continue
            for d_row, d_col in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nr, nc = row + d_row, col + d_col
                if 0 <= nr < BOARD_SIZE and 0 <= nc < BOARD_SIZE and board[nr][nc] in empty_values:
                    adjacent_empty_spaces.add((nr, nc))

    return len(adjacent_empty_spaces)


def normalize_shape(shape: list[tuple[int, int]]) -> list[tuple[int, int]]:
    """Normalize a shape so its minimum offsets start at zero."""
    min_col = min(col for col, _ in shape)
    min_row = min(row for _, row in shape)
    return [(col - min_col, row - min_row) for col, row in shape]


def _build_ring_cycle(layer: int, size: int = BOARD_SIZE) -> list[tuple[int, int]]:
    """Build the perimeter positions for a square ring in clockwise order."""
    left = layer
    top = layer
    right = size - 1 - layer
    bottom = size - 1 - layer

    if left > right or top > bottom:
        return []

    if left == right and top == bottom:
        return [(left, top)]

    cycle: list[tuple[int, int]] = []
    cycle.extend((col, top) for col in range(left, right + 1))
    cycle.extend((right, row) for row in range(top + 1, bottom + 1))
    cycle.extend((col, bottom) for col in range(right - 1, left - 1, -1))
    cycle.extend((left, row) for row in range(bottom - 1, top, -1))
    return cycle


def _iter_ring_positions(
    layer: int,
    start_corner: str,
    traversal_direction: str,
    size: int = BOARD_SIZE,
) -> list[tuple[int, int]]:
    """Iterate a ring perimeter from a corner clockwise or counterclockwise."""
    cycle = _build_ring_cycle(layer, size)
    if len(cycle) <= 1:
        return cycle

    corners = {
        "top_left": (layer, layer),
        "top_right": (size - 1 - layer, layer),
        "bottom_right": (size - 1 - layer, size - 1 - layer),
        "bottom_left": (layer, size - 1 - layer),
    }

    start = corners.get(start_corner)
    if start is None:
        return cycle

    start_index = cycle.index(start)
    if traversal_direction == "clockwise":
        step = 1
    elif traversal_direction == "counterclockwise":
        step = -1
    else:
        return cycle

    return [cycle[(start_index + step * offset) % len(cycle)] for offset in range(len(cycle))]


def _iter_solo_ambush_positions(card: ExploreCard, size: int = BOARD_SIZE) -> list[tuple[int, int]]:
    """Return board positions in official solo ambush search order."""
    if card.solo_start_corner is None or card.solo_traversal_direction is None:
        return []

    ordered_positions: list[tuple[int, int]] = []
    layer_count = (size + 1) // 2
    for layer in range(layer_count):
        ordered_positions.extend(
            _iter_ring_positions(
                layer,
                card.solo_start_corner,
                card.solo_traversal_direction,
                size,
            )
        )
    return ordered_positions


def find_solo_ambush_placement(
    board: list[list[int]],
    card: ExploreCard,
) -> Optional[tuple[list[tuple[int, int]], tuple[int, int]]]:
    """Find the official solo ambush placement without rotating or flipping."""
    if not card.is_ambush or not card.shapes:
        return None

    shape = normalize_shape(card.shapes[0])
    for position in _iter_solo_ambush_positions(card):
        if can_place_shape(board, shape, position):
            return shape, position
    return None


# ==============================================================================
# Scoring
# ==============================================================================

def calculate_season_score(board: list[list[int]], scoring_cards: dict[str, ScoringCard], season: Season) -> dict:
    """Calculate the score for a season."""
    scores = {}
    total = 0
    
    for edict in season.edicts:
        card = scoring_cards[edict]
        score = int(card.scoring_function(board))
        scores[edict] = {
            "card_name": card.name,
            "score": score
        }
        total += score
    
    return {
        "edict_scores": scores,
        "total": int(total)
    }


def calculate_final_score(
    board: list[list[int]],
    coins: int,
    season_scores: dict[str, int]
) -> int:
    """Calculate the final score including coins and all season scores."""
    total = coins
    for season_name, score in season_scores.items():
        total += score
    return total


# ==============================================================================
# Player Board State
# ==============================================================================

@dataclass
class PlayerBoardState:
    """Represents a player's board state during the game."""
    board: list[list[int]] = field(default_factory=create_initial_board)
    coins: int = 0
    unclaimed_mountains: list[tuple[int, int]] = field(default_factory=lambda: MOUNTAINS.copy())
    season_scores: dict[str, int] = field(default_factory=dict)
    season_edict_scores: dict[str, dict[str, dict[str, int | str]]] = field(default_factory=dict)
    season_monster_penalties: dict[str, int] = field(default_factory=dict)
    season_coin_scores: dict[str, int] = field(default_factory=dict)
    
    def to_dict(self) -> dict:
        """Convert to dictionary for serialization."""
        return {
            "board": self.board,
            "coins": self.coins,
            "unclaimed_mountains": self.unclaimed_mountains,
            "season_scores": self.season_scores,
            "season_edict_scores": self.season_edict_scores,
            "season_monster_penalties": self.season_monster_penalties,
            "season_coin_scores": self.season_coin_scores,
        }
    
    @classmethod
    def from_dict(cls, data: dict) -> "PlayerBoardState":
        """Create from dictionary."""
        state = cls()
        state.board = data["board"]
        state.coins = data["coins"]
        state.unclaimed_mountains = [tuple(m) for m in data["unclaimed_mountains"]]
        state.season_scores = data["season_scores"]
        state.season_edict_scores = data.get("season_edict_scores", {})
        state.season_monster_penalties = data.get("season_monster_penalties", {})
        state.season_coin_scores = data.get("season_coin_scores", {})
        return state
