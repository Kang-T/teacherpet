import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import bird_common as BC
def main(): BC.build_stage("rooster", 0xFBF3E4, 0xF7DFA8, comb=1.5, wattle=1.3, tail=1.6, ruff_hex=0xF3D48E)
if __name__ == "__main__": main()
