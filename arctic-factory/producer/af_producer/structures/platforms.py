"""Stub."""
from .kit import Part


def block(k):
    k.box((0, 2, 0), (6, 4, 4), "painted-steel", (.7, .1, .1))


PARTS = (Part("platforms_test", "Test block", "land", block),)
