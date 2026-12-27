"""Build all 11 low-poly TeacherPet v2.7 .glb models (egg, birds, pigs, coop, pigsty, garden, props)."""
import os
import sys
sys.path.insert(0, os.path.dirname(__file__))

import build_egg
import build_chick
import build_young
import build_hen
import build_rooster
import build_pig
import build_diorama
import verify_glb


def main():
    build_egg.main()
    build_chick.main()
    build_young.main()
    build_hen.main()
    build_rooster.main()
    build_pig.main()
    build_diorama.main()
    verify_glb.main()


if __name__ == "__main__":
    main()
