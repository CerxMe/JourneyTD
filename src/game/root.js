it = iter(it)
return iter(lambda: tuple(islice(it, size)), ())